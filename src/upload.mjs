import { ImageBridgeError } from "./errors.mjs";
import { validateDestination, githubToken, uploadImageToGitHub } from "./github.mjs";
import { readImage } from "./inspect.mjs";
import { convertImage, conversionStats, MAX_CONVERSION_INPUT_BYTES, conversionFormats } from "./convert.mjs";

// MCPからの実行とテストで同じ処理順序を使う。
export async function uploadGithubImage({ url, repo, path, branch, transform, expected_blob_sha }, env, {
  read = readImage, upload = uploadImageToGitHub
} = {}) {
  const allowedOwners = env.GITHUB_ALLOWED_OWNERS || "";
  validateDestination(null, { path, repo, branch, allowedOwners, expected_blob_sha });
  const token = githubToken(env);
  if (transform !== undefined) {
    if (!env.IMAGES) throw new ImageBridgeError("Cloudflare Images binding is not configured");
    if (!conversionFormats.includes(transform.format)) throw new ImageBridgeError("Unsupported output format");
    validateDestination({ format: transform.format }, { path, repo, branch, allowedOwners, expected_blob_sha });
    const source = await read(url, { maxBytes: MAX_CONVERSION_INPUT_BYTES });
    const image = await convertImage(source, transform, env);
    const result = await upload(image, { path, repo, branch, allowedOwners, token, expected_blob_sha });
    return { ...result, ...conversionStats(source, image) };
  }
  const image = await read(url);
  validateDestination(image, { path, repo, branch, allowedOwners, expected_blob_sha });
  return upload(image, { path, repo, branch, allowedOwners, token, expected_blob_sha });
}
