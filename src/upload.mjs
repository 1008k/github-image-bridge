import { imageDimensions } from "./metadata.mjs";
import { ImageBridgeError } from "./errors.mjs";
import { validateDestination, githubToken, uploadImageToGitHub } from "./github.mjs";
import { readImage, MAX_BYTES } from "./inspect.mjs";
import { convertImage, conversionStats, MAX_CONVERSION_INPUT_BYTES, conversionFormats } from "./convert.mjs";

export function validateUpload({ repo, path, branch, transform, expected_blob_sha, commit_message }, env) {
  const allowedOwners = env.GITHUB_ALLOWED_OWNERS || "";
  validateDestination(null, { path, repo, branch, allowedOwners, expected_blob_sha, commit_message });
  const token = githubToken(env);
  if (transform !== undefined) {
    if (!env.IMAGES) throw new ImageBridgeError("Cloudflare Images binding is not configured");
    if (!conversionFormats.includes(transform.format)) throw new ImageBridgeError("Unsupported output format");
    validateDestination({ format: transform.format }, { path, repo, branch, allowedOwners, expected_blob_sha, commit_message });
  }
  return { allowedOwners, token, maxBytes: transform === undefined ? MAX_BYTES : MAX_CONVERSION_INPUT_BYTES };
}

// URL取得と直接PUTで同じ検証・変換・保存処理を使う。
export async function uploadGithubImage({ url, repo, path, branch, transform, expected_blob_sha, commit_message }, env, {
  read = readImage, upload = uploadImageToGitHub
} = {}) {
  const destination = { repo, path, branch, expected_blob_sha, commit_message };
  const { allowedOwners, token, maxBytes } = validateUpload({ ...destination, transform }, env);
  const source = await read(url, { maxBytes });
  if (transform !== undefined) {
    const image = await convertImage(source, transform, env);
    const [result, dimensions] = await Promise.all([
      upload(image, { path, repo, branch, allowedOwners, token, expected_blob_sha, commit_message }),
      imageDimensions(image, env)
    ]);
    return { ...result, ...conversionStats(source, image), ...dimensions };
  }
  validateDestination(source, { path, repo, branch, allowedOwners, expected_blob_sha, commit_message });
  const [result, dimensions] = await Promise.all([
    upload(source, { path, repo, branch, allowedOwners, token, expected_blob_sha, commit_message }),
    imageDimensions(source, env)
  ]);
  return { ...result, ...dimensions };
}
