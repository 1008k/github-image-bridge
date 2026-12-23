import { ImageBridgeError, publicToolError } from "./errors.mjs";
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import pkg from "../package.json" with { type: "json" };
import { uploadGithubImage } from "./upload.mjs";
import { prepareUpload } from "./direct-upload.mjs";
import { downloadGithubImage, imageToMcpContent, imageMetadata } from "./download.mjs";
import { transformGithubImage, convertImage, conversionFormats, MAX_CONVERSION_INPUT_BYTES } from "./convert.mjs";
import { formats } from "./formats.mjs";
import { MAX_BYTES } from "./inspect.mjs";
import { imageDimensions } from "./metadata.mjs";
const supportedFormats = Object.keys(formats).map(format => format.toUpperCase()).join(", ");
const transferLimit = MAX_BYTES / 1_000_000;
const fileSpec = z.strictObject({
  download_url: z.string(),
  file_id: z.string(),
  mime_type: z.string().optional(),
  file_name: z.string().optional()
});
const expectedBlobSha = z.string().regex(/^[a-f0-9]{40}$/).optional().describe("Set only for an explicitly requested replacement: current Git blob SHA of the destination file on the destination branch, not SHA-256. Missing or mismatched files are rejected.");
const commitMessage = z.string().min(1).max(500).optional().describe("Optional single-line Git commit message. Omit for the generated default. Never include credentials or signed URLs.");
const destinationSchema = {
  repo: z.string().describe("Destination repository (owner/name)"),
  path: z.string().describe("Destination relative image path"),
  expected_blob_sha: expectedBlobSha,
  commit_message: commitMessage,
  branch: z.string().describe("Existing destination working branch; main is not selected automatically")
};
const imageDetailFields = {
  github_url: z.string().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional()
};
const saveResultFields = {
  repo: z.string(), branch: z.string(), path: z.string(),
  commit_sha: z.string().nullable(), blob_sha: z.string().nullable(),
  size_bytes: z.number(), sha256: z.string(), format: z.string(), ...imageDetailFields
};
const saveResultSchema = z.object({ ...saveResultFields, original_bytes: z.number().optional(), converted_bytes: z.number().optional(), reduction_ratio: z.number().optional() });
// MCP output schemas use an object root. The tool returns either a saved image or a pending upload grant.
const uploadResultSchema = saveResultSchema.partial().extend({
  upload_url: z.string().optional(), upload_token: z.string().optional(), method: z.literal("PUT").optional(),
  expires_in: z.number().optional(), max_bytes: z.number().optional()
});
const downloadResultSchema = z.object({
  repo: z.string(), path: z.string(), ref: z.string().nullable(),
  format: z.string(), size_bytes: z.number(), sha256: z.string(), blob_sha: z.string(), ...imageDetailFields,
  preview: z.object({ format: z.string(), size_bytes: z.number(), width: z.number().optional(), height: z.number().optional() }).optional()
});
const transformResultSchema = z.object({
  ...saveResultFields, source_path: z.string(), original_bytes: z.number().optional(),
  converted_bytes: z.number().optional(), reduction_ratio: z.number().optional()
});
const resultContent = result => ({
  structuredContent: result,
  content: [{ type: "text", text: JSON.stringify(result) }]
});
const errorContent = publicToolError;
export const conversionSchema = z.strictObject({
  format: z.enum(conversionFormats),
  quality: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  fit: z.enum(["scale-down", "contain", "cover", "crop", "pad", "squeeze"]).optional(),
  anim: z.boolean().optional(),
  gravity: z.union([
    z.enum(["face", "left", "right", "top", "bottom", "center", "auto", "entropy"]),
    z.strictObject({
      x: z.number().optional(),
      y: z.number().optional(),
      mode: z.enum(["remainder", "box-center"]).optional()
    })
  ]).optional().describe("Crop position or point of interest"),
  background: z.string().optional().describe("CSS color for transparent areas and padding"),
  segment: z.literal("foreground").optional().describe("Remove the background using AI and retain the subject"),
  trim: z.union([z.literal("border"), z.strictObject({
    top: z.number().optional(),
    right: z.number().optional(),
    bottom: z.number().optional(),
    left: z.number().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    border: z.union([z.boolean(), z.strictObject({
      color: z.string().optional(),
      tolerance: z.number().optional(),
      keep: z.number().optional()
    })]).optional()
  })]).optional().describe("Trim edges: use border for automatic detection or numeric values for each edge"),
  rotate: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
  flip: z.enum(["h", "v", "hv"]).optional(),
  brightness: z.number().optional(),
  contrast: z.number().optional(),
  saturation: z.number().optional(),
  gamma: z.number().optional(),
  sharpen: z.number().optional(),
  blur: z.number().optional(),
  border: z.strictObject({
    color: z.string().optional(),
    width: z.number().optional(),
    top: z.number().optional(),
    right: z.number().optional(),
    bottom: z.number().optional(),
    left: z.number().optional()
  }).optional()
});

export const transformSchema = z.strictObject({
  repo: z.string().describe("Source repository (owner/name)"),
  destination_repo: z.string().optional().describe("Destination repository; defaults to source repository. Specify branch for cross-repository transfers."),
  path: z.string().describe("Source image path"),
  ref: z.string().describe("Source branch, tag or commit"),
  branch: z.string().optional().describe("Existing destination working branch; defaults to ref"),
  output_path: z.string().optional().describe("Destination image path; required unless dry_run=true"),
  dry_run: z.boolean().optional().describe("Transform and return image and metadata without saving. Requires format; omit destination options."),
  expected_blob_sha: expectedBlobSha,
  commit_message: commitMessage,
  ...conversionSchema.shape,
  format: conversionSchema.shape.format.optional().describe("Omit for byte-preserving copy; required for conversion options")
});

export function makeServer(env) {
  const server = new McpServer({ name: pkg.name, version: pkg.version });
  if (env.GITHUB_TOKEN) {
    const upload = async input => {
      try {
        return resultContent(await uploadGithubImage(input, env));
      } catch (error) {
        return errorContent(error);
      }
    };
    const conversionInput = env.IMAGES ? { transform: conversionSchema.optional().describe("Optional conversion before saving. Only the final image is committed; input limit 20 MB, output limit 5 MB.") } : {};
    const description = `Add an image (${supportedFormats}) to an existing branch in an allowed GitHub repository. Maximum ${transferLimit} MB without conversion. SVG supports transfer only. Create only by default; replace only with explicit expected_blob_sha.${env.IMAGES ? " Optionally transform raster images before saving to avoid intermediate commits." : ""}`;
    const annotations = { readOnlyHint: false, openWorldHint: true, destructiveHint: true, idempotentHint: false };
    server.registerTool("upload_github_image", {
      title: "Upload an image to GitHub",
      description: `${description} Use a client-provided file attachment via openai/fileParams. If the client can send local binary files directly over HTTPS, omit file to obtain a short-lived upload URL and bearer token, then PUT the raw image bytes with Authorization: Bearer <upload_token>. Do not expose the token in chat or logs. The image is saved only after the PUT succeeds.`,
      inputSchema: z.strictObject({ file: fileSpec.optional(), ...destinationSchema, ...conversionInput }),
      outputSchema: uploadResultSchema,
      annotations,
      _meta: { "openai/fileParams": ["file"] }
    }, async ({ file, ...destination }) => {
      if (file === undefined) {
        try { return resultContent(await prepareUpload(destination, env)); }
        catch (error) { return errorContent(error); }
      }
      if (!file.file_id.trim()) return errorContent(new ImageBridgeError("Missing file_id"));
      return upload({ ...destination, url: file.download_url });
    });
    server.registerTool("import_github_image", {
      title: "Import an image from a URL to GitHub",
      description: `${description} Use a trusted, directly accessible HTTPS image URL, without redirects or additional authentication headers. Private GitHub raw URLs are not authenticated; use transform_github_image for repository images. Do not invent URLs or expose signed URLs in chat.`,
      inputSchema: z.strictObject({
        url: z.string().describe("Trusted direct HTTPS image URL"),
        ...destinationSchema, ...conversionInput
      }),
      outputSchema: saveResultSchema,
      annotations
    }, upload);
  }
  if (env.GITHUB_TOKEN) {
    server.registerTool("download_github_image", {
      title: "Download a GitHub image",
      description: `Retrieve an image from an allowed GitHub repository. Set metadata_only=true to verify size, format, Git blob SHA and SHA-256 without returning image content. Set preview_width to request a reduced-size visual preview instead of original image content. SVG requires metadata_only=true. Supported formats: ${supportedFormats}. Maximum ${transferLimit} MB.`,
      inputSchema: z.strictObject({
        repo: z.string().describe("Source repository (owner/name)"),
        path: z.string().describe("Image path within the repository"),
        ref: z.string().optional().describe("Branch, tag or commit; defaults to the default branch"),
        metadata_only: z.boolean().optional().describe("Return metadata only, without image bytes; use for verification instead of visual review"),
        preview_width: z.number().int().min(1).max(2048).optional().describe("Maximum preview width in pixels; no upscaling. Requires Images Binding and cannot be combined with metadata_only.")
      }),
      // Keep multimodal content visible to clients that project schema-defined outputs.
      // Validate metadata internally instead of advertising an output schema.
      annotations: { readOnlyHint: true, openWorldHint: true, destructiveHint: false, idempotentHint: true }
    }, async ({ repo, path, ref, metadata_only = false, preview_width }) => {
      try {
        if (preview_width !== undefined && metadata_only) throw new ImageBridgeError("preview_width cannot be combined with metadata_only");
        if (preview_width !== undefined && !env.IMAGES) throw new ImageBridgeError("Cloudflare Images binding is not configured");
        const image = await downloadGithubImage({ repo, path, ref }, env, { includeFileUrl: true });
        const [metadata, dimensions] = await Promise.all([imageMetadata(image), imageDimensions(image, env)]);
        const preview = preview_width === undefined ? undefined : await convertImage(image, { format: "webp", width: preview_width, fit: "scale-down", anim: false }, env);
        const previewMetadata = preview ? { format: preview.format, size_bytes: preview.size_bytes, ...await imageDimensions(preview, env) } : undefined;
        const result = resultContent(downloadResultSchema.parse({ repo, path, ref: ref ?? null, ...(image.github_url ? { github_url: image.github_url } : {}), ...metadata, ...dimensions, ...(previewMetadata ? { preview: previewMetadata } : {}) }));
        if (!metadata_only) result.content.push(imageToMcpContent(preview ? { ...preview, mime_type: formats[preview.format] } : image));
        return result;
      } catch (error) {
        return errorContent(error);
      }
    });
  }
  if (env.GITHUB_TOKEN) {
    server.registerTool("transform_github_image", {
      title: "Copy or transform a GitHub image",
      description: `SVG supports copying only. Omit format and all conversion options to copy original bytes (maximum ${transferLimit} MB, no Images binding required). Specify format to use Cloudflare Images to change image format, size or quality, remove backgrounds, trim edges, adjust colors and more. Save in the source or another allowed repository on an existing destination branch (defaults to ref only within the source repository). Input limit: ${MAX_CONVERSION_INPUT_BYTES / 1_000_000} MB; output limit: ${transferLimit} MB. Set dry_run=true to preview a conversion without saving. Create only by default; replace only with explicit expected_blob_sha. Unspecified options use Cloudflare defaults.`,
      inputSchema: transformSchema,
      // Do not advertise an output schema: clients must retain multimodal preview content.
      annotations: { readOnlyHint: false, openWorldHint: true, destructiveHint: true, idempotentHint: false }
    }, async (input) => {
      try {
        if (!input.dry_run && input.output_path === undefined) throw new ImageBridgeError("Destination image path is required");
        const result = await transformGithubImage(input, env);
        if (input.dry_run) {
          const response = resultContent(result.metadata);
          response.content.push(imageToMcpContent({ ...result.image, mime_type: formats[result.image.format] }));
          return response;
        }
        return resultContent(transformResultSchema.parse(result));
      } catch (error) {
        return errorContent(error);
      }
    });
  }
  return server;
}
