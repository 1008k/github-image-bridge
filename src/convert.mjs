import { copyGithubImage } from "./copy.mjs";
import { imageDimensions } from "./metadata.mjs";
import { ImageBridgeError } from "./errors.mjs";
import { downloadGithubImage } from "./download.mjs";
import { formats, detectFormat } from "./formats.mjs";
import { readLimitedBytes } from "./inspect.mjs";
import { validateDestination, githubToken, uploadImageToGitHub } from "./github.mjs";

// Images Bindingのinput()上限。通常のMCP転送上限とは区別する。
export const MAX_CONVERSION_INPUT_BYTES = 20_000_000;
export const conversionFormats = ["webp", "avif", "jpeg", "png", "gif"];

export async function transformGithubImage({ repo, path, ref, destination_repo, branch, output_path, expected_blob_sha, commit_message, dry_run = false, format, quality, anim, ...transformOptions }, env, {
  download = downloadGithubImage, upload = uploadImageToGitHub
} = {}) {
  const allowedOwners = env.GITHUB_ALLOWED_OWNERS || "";
  validateDestination(null, { repo, path, branch: ref, allowedOwners });
  if (dry_run) {
    if (format === undefined) throw new ImageBridgeError("Format is required for dry_run");
    if (output_path !== undefined || branch !== undefined || expected_blob_sha !== undefined || commit_message !== undefined || destination_repo !== undefined) throw new ImageBridgeError("dry_run does not accept destination options");
    if (!env.IMAGES) throw new ImageBridgeError("Cloudflare Images binding is not configured");
    githubToken(env);
    const source = await download({ repo, path, ref }, env, { maxBytes: MAX_CONVERSION_INPUT_BYTES });
    const image = await convertImage(source, { format, quality, anim, ...transformOptions }, env);
    return { image, metadata: { dry_run: true, repo, source_path: path, ref, format: image.format, size_bytes: image.size_bytes, sha256: image.sha256, ...conversionStats(source, image), ...await imageDimensions(image, env) } };
  }
  destination_repo ??= repo;
  validateDestination(null, { repo: destination_repo, path: output_path, branch: branch ?? ref, allowedOwners, expected_blob_sha, commit_message });
  const sameRepo = repo.toLowerCase() === destination_repo.toLowerCase();
  if (branch === undefined && !sameRepo) throw new ImageBridgeError("Destination branch is required for cross-repository transfers");
  branch ??= ref;
  if (format === undefined) {
    if ([quality, anim, ...Object.values(transformOptions)].some(value => value !== undefined)) throw new ImageBridgeError("Format is required for conversion options");
    return { ...await copyGithubImage({ repo, path, ref, destination_repo, branch, output_path, expected_blob_sha, commit_message }, env, { download, upload }), source_path: path };
  }
  if (!env.IMAGES) throw new ImageBridgeError("Cloudflare Images binding is not configured");
  validateDestination({ format }, { repo: destination_repo, path: output_path, branch, allowedOwners, expected_blob_sha, commit_message });
  if (sameRepo && ref === branch && path === output_path && expected_blob_sha === undefined) throw new ImageBridgeError("Source and destination paths must be different");
  if (!conversionFormats.includes(format)) throw new ImageBridgeError("Unsupported output format");
  const token = githubToken(env);
  const source = await download({ repo, path, ref }, env, { maxBytes: MAX_CONVERSION_INPUT_BYTES });
  const converted = await convertImage(source, { format, quality, anim, ...transformOptions }, env);
  const [result, dimensions] = await Promise.all([
    upload(converted, { repo: destination_repo, path: output_path, branch, allowedOwners, token, expected_blob_sha, commit_message }),
    imageDimensions(converted, env)
  ]);
  return { ...result, source_path: path, ...conversionStats(source, converted), ...dimensions };
}

export function conversionStats(source, converted) {
  return { original_bytes: source.size_bytes, converted_bytes: converted.size_bytes, reduction_ratio: 1 - converted.size_bytes / source.size_bytes };
}

export async function convertImage(source, { format, quality, anim, ...transformOptions }, env) {
  if (source.format === "svg") throw new ImageBridgeError("SVG transformation is not supported; copy without conversion instead", "UNSUPPORTED_FORMAT");
  if (!env.IMAGES) throw new ImageBridgeError("Cloudflare Images binding is not configured");
  if (!conversionFormats.includes(format)) throw new ImageBridgeError("Unsupported output format");
  const transform = Object.fromEntries(Object.entries(transformOptions).filter(([, value]) => value !== undefined));
  const output = Object.fromEntries(Object.entries({ format: formats[format], quality, anim }).filter(([, value]) => value !== undefined));
  let response;
  try {
    let image = env.IMAGES.input(new Blob([source.bytes]).stream());
    if (Object.keys(transform).length) image = image.transform(transform);
    response = (await image.output(output)).response();
  } catch {
    throw new ImageBridgeError("Image transformation failed", "TRANSFORM_FAILED");
  }
  if (!response.ok) throw new ImageBridgeError(`Image transformation failed: HTTP ${response.status}`, "TRANSFORM_FAILED", { http_status: response.status });
  const bytes = await readLimitedBytes(response, undefined, undefined, "Transformed image body read failed");
  const actualFormat = detectFormat(bytes);
  if (actualFormat !== format && !(format === "png" && actualFormat === "apng")) throw new ImageBridgeError("Transformed image format does not match the requested format");
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
  return { bytes, format: actualFormat, size_bytes: bytes.length, sha256 };
}
