import { ImageBridgeError, fetchForOperation } from "./errors.mjs";
import { detectFormat, formats } from "./formats.mjs";
import { readLimitedBytes, MAX_BYTES } from "./inspect.mjs";
import { githubToken, githubFileUrl, validateDestination, validateImageLocation, resolveRegularSource } from "./github.mjs";

const API = "https://api.github.com";

// MCP image content is base64 on the wire; this does not create a ChatGPT file ID.
export function imageToMcpContent(image) {
  let binary = "";
  for (let i = 0; i < image.bytes.length; i += 8192)
    binary += String.fromCharCode(...image.bytes.subarray(i, i + 8192));
  return { type: "image", mimeType: image.mime_type, data: btoa(binary) };
}

export async function imageMetadata(image) {
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", image.bytes)), b => b.toString(16).padStart(2, "0")).join("");
  // Gitのblob IDはファイル内容とヘッダーのSHA-1。画像のSHA-256とは別物。
  const header = new TextEncoder().encode(`blob ${image.bytes.length}\0`);
  const blob = new Uint8Array(header.length + image.bytes.length);
  blob.set(header);
  blob.set(image.bytes, header.length);
  const blob_sha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1", blob)), b => b.toString(16).padStart(2, "0")).join("");
  return { format: image.format, size_bytes: image.size_bytes, sha256, blob_sha };
}

export async function downloadGithubImage({ repo, path, ref }, env, {
  fetchImpl = fetch, maxBytes = MAX_BYTES, includeFileUrl = false, requireRegularFile = false
} = {}) {
  const allowedOwners = env.GITHUB_ALLOWED_OWNERS || "";
  validateImageLocation({ repo, path, allowedOwners });
  if (ref !== undefined) validateDestination(null, { repo, path, branch: ref, allowedOwners });

  const token = githubToken(env);
  const url = `${API}/repos/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const source = requireRegularFile ? await resolveRegularSource({ repo, path, ref, token, fetchImpl }) : null;
  const readRef = source?.ref ?? ref;
  const fullUrl = readRef === undefined ? url : url + "?ref=" + encodeURIComponent(readRef);
  const signal = AbortSignal.timeout(15_000);
  const response = await fetchForOperation(fetchImpl, fullUrl, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github.raw+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "github-image-bridge"
    },
    redirect: "manual",
    signal
  }, "GitHub image download failed", "GITHUB_DOWNLOAD_FAILED");
  if (response.status !== 200) throw new ImageBridgeError(`GitHub image download failed: HTTP ${response.status}`, "GITHUB_DOWNLOAD_FAILED", { http_status: response.status });
  const bytes = await readLimitedBytes(response, maxBytes, signal, "GitHub image download body read failed");
  const format = detectFormat(bytes);
  if (!format) throw new ImageBridgeError("Unsupported image format", "UNSUPPORTED_FORMAT");
  validateDestination({ format }, { repo, path, branch: ref ?? "main", allowedOwners });
  const image = { bytes, format, mime_type: formats[format], size_bytes: bytes.length };
  if (source && (await imageMetadata(image)).blob_sha !== source.blobSha) throw new ImageBridgeError("Source blob SHA mismatch", "GITHUB_SOURCE_FAILED");
  if (includeFileUrl) {
    let linkRef = ref;
    if (linkRef === undefined) {
      // Do not assume the default branch is main. Link lookup is best-effort.
      try {
        const repository = await fetchImpl(`${API}/repos/${repo}`, {
          headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json",
            "x-github-api-version": "2022-11-28", "user-agent": "github-image-bridge" },
          redirect: "manual", signal: AbortSignal.timeout(3000)
        });
        if (repository.ok) {
          const { default_branch } = await repository.json();
          validateDestination(null, { repo, path, branch: default_branch, allowedOwners });
          linkRef = default_branch;
        }
      } catch {
        // A metadata lookup failure must not prevent image retrieval.
      }
    }
    if (linkRef !== undefined) image.github_url = githubFileUrl(repo, linkRef, path);
  }
  return image;
}
