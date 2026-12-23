import { ImageBridgeError } from "./errors.mjs";
import { downloadGithubImage } from "./download.mjs";
import { validateDestination, githubToken, uploadImageToGitHub } from "./github.mjs";
import { imageDimensions } from "./metadata.mjs";

export async function copyGithubImage({ repo, path, ref, destination_repo = repo, branch, output_path, expected_blob_sha, commit_message }, env, {
  download = downloadGithubImage, upload = uploadImageToGitHub
} = {}) {
  const allowedOwners = env.GITHUB_ALLOWED_OWNERS || "";
  validateDestination(null, { repo, path, branch: ref, allowedOwners });
  const destination = { repo: destination_repo, path: output_path, branch, allowedOwners, expected_blob_sha, commit_message };
  validateDestination(null, destination);
  if (repo.toLowerCase() === destination_repo.toLowerCase() && ref === branch && path === output_path)
    throw new ImageBridgeError("Source and destination paths must be different");
  const token = githubToken(env);
  const source = await download({ repo, path, ref }, env);
  validateDestination(source, destination);
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", source.bytes)), b => b.toString(16).padStart(2, "0")).join("");
  const [result, dimensions] = await Promise.all([
    upload({ ...source, sha256 }, { ...destination, token }),
    imageDimensions(source, env)
  ]);
  return { ...result, ...dimensions };
}
