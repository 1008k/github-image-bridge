import { ImageBridgeError } from "./errors.mjs";
import { downloadGithubImage, imageMetadata } from "./download.mjs";
import { validateDestination, githubToken, uploadImageToGitHub } from "./github.mjs";
import { imageDimensions } from "./metadata.mjs";

export async function copyGithubImage({ repo, path, ref, destination_repo = repo, branch, output_path, expected_blob_sha }, env, {
  download = downloadGithubImage, upload = uploadImageToGitHub
} = {}) {
  const allowedOwners = env.GITHUB_ALLOWED_OWNERS || "";
  validateDestination(null, { repo, path, branch: ref, allowedOwners });
  const destination = { repo: destination_repo, path: output_path, branch, allowedOwners, expected_blob_sha };
  validateDestination(null, destination);
  if (repo.toLowerCase() === destination_repo.toLowerCase() && ref === branch && path === output_path)
    throw new ImageBridgeError("Source and destination paths must be different");
  const token = githubToken(env);
  const source = await download({ repo, path, ref }, env, { requireRegularFile: true });
  validateDestination(source, destination);
  const metadata = await imageMetadata(source);
  const [result, dimensions] = await Promise.all([
    upload({ ...source, ...metadata }, { ...destination, token }),
    imageDimensions(source, env)
  ]);
  return { ...result, ...dimensions };
}
