import { ImageBridgeError, fetchForOperation } from "./errors.mjs";
import { extensions } from "./formats.mjs";
const API = "https://api.github.com";

function encodePath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

// Links contain only validated repository coordinates, never credentials.
export function githubFileUrl(repo, ref, path) {
  return `https://github.com/${repo}/blob/${encodePath(ref)}/${encodePath(path)}`;
}

export function validateImageLocation({ path, repo, allowedOwners = "" }) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo ?? "")) throw new ImageBridgeError("Invalid GitHub repository");
  const owners = allowedOwners.split(",").map(owner => owner.trim().toLowerCase()).filter(Boolean);
  if (!owners.includes(repo.split("/")[0].toLowerCase())) throw new ImageBridgeError("Repository owner is not allowed");
  if (typeof path !== "string" || !/^[A-Za-z0-9_./@-]+\.[A-Za-z0-9]+$/.test(path) || !extensions.has(path.split(".").pop().toLowerCase()) || path.split("/").some(segment => !segment || segment === "." || segment === ".."))
    throw new ImageBridgeError("Invalid image path");
}

export function validateDestination(image, { path, repo, branch, allowedOwners = "", expected_blob_sha }) {
  if (expected_blob_sha !== undefined && (typeof expected_blob_sha !== "string" || !/^[a-f0-9]{40}$/.test(expected_blob_sha))) throw new ImageBridgeError("Invalid expected blob SHA");
  validateImageLocation({ path, repo, allowedOwners });
  if (typeof branch !== "string" || !branch || branch.length > 200 || branch.startsWith("/") || branch.endsWith("/") || branch.includes("..") || branch.includes("//") || branch.includes("@{") || !/^[A-Za-z0-9][A-Za-z0-9._\/-]*$/.test(branch)) throw new ImageBridgeError("Invalid GitHub branch or ref");
  const ext = extensions.get(path.split(".").pop().toLowerCase());
  if (image && ext !== image.format && !(ext === "png" && image.format === "apng")) throw new ImageBridgeError("Image format does not match the file extension");
}

// Contents API can dereference symlinks and report submodules as files.
async function verifyReplacementTree({ repo, path, treeSha, expectedBlobSha, headers, fetchImpl }) {
  const parts = path.split("/");
  for (let i = 0; i < parts.length; i++) {
    if (!/^[a-f0-9]{40}$/.test(treeSha ?? "")) throw new ImageBridgeError("Invalid GitHub destination tree");
    const response = await fetchForOperation(fetchImpl, `${API}/repos/${repo}/git/trees/${treeSha}`, { headers, redirect: "manual", signal: AbortSignal.timeout(15_000) }, "GitHub tree check failed");
    if (response.status !== 200) throw new ImageBridgeError(`GitHub tree check failed: HTTP ${response.status}`);
    const tree = await response.json();
    if (tree.truncated || !Array.isArray(tree.tree)) throw new ImageBridgeError("Incomplete GitHub destination tree");
    const entry = tree.tree.find(item => item.path === parts[i]);
    if (i === parts.length - 1) {
      if (entry?.type !== "blob" || !["100644", "100755"].includes(entry.mode) || entry.sha !== expectedBlobSha) throw new ImageBridgeError("Destination blob SHA mismatch or not a regular file");
    } else {
      if (entry?.type !== "tree" || entry.mode !== "040000") throw new ImageBridgeError("Destination path is not a regular directory");
      treeSha = entry.sha;
    }
  }
}

export async function uploadImageToGitHub(image, { path, repo, branch, allowedOwners = "", token, expected_blob_sha, fetchImpl = fetch }) {
  if (!token) throw new ImageBridgeError("GitHub token is not configured");
  validateDestination(image, { path, repo, branch, allowedOwners, expected_blob_sha });
  const url = `${API}/repos/${repo}/contents/${encodePath(path)}`;
  const headers = {
    "authorization": `Bearer ${token}`,
    "accept": "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "github-image-bridge"
  };
  // ブランチが存在することを確認し、既定ブランチへのフォールバックを防ぐ。
  const branchCheck = await fetchForOperation(fetchImpl, `${API}/repos/${repo}/branches/${encodeURIComponent(branch)}`, { headers, redirect: "manual", signal: AbortSignal.timeout(15_000) }, "GitHub branch check failed");
  if (branchCheck.status !== 200) throw new ImageBridgeError(`GitHub branch check failed: HTTP ${branchCheck.status}`);
  // SHAを指定した場合だけ既存ファイルの更新を許可する。
  const probe = await fetchForOperation(fetchImpl, url + "?ref=" + encodeURIComponent(branch), { headers, redirect: "manual", signal: AbortSignal.timeout(15_000) }, "GitHub destination check failed");
  if (probe.status === 200) {
    if (expected_blob_sha === undefined) throw new ImageBridgeError("Destination file already exists; refusing to overwrite");
    const existing = await probe.json();
    if (existing.type !== "file" || existing.sha !== expected_blob_sha) throw new ImageBridgeError("Destination blob SHA mismatch or not a regular file");
    const branchInfo = await branchCheck.json();
    await verifyReplacementTree({ repo, path, treeSha: branchInfo.commit?.commit?.tree?.sha, expectedBlobSha: expected_blob_sha, headers, fetchImpl });
  } else if (probe.status === 404) {
    if (expected_blob_sha !== undefined) throw new ImageBridgeError("Destination file does not exist; refusing to replace");
  } else {
    throw new ImageBridgeError(`GitHub destination check failed: HTTP ${probe.status}`);
  }
  // 大きな画像でも引数の上限に達しないよう、分割してエンコードする。
  let binary = "";
  for (let i = 0; i < image.bytes.length; i += 8192) binary += String.fromCharCode(...image.bytes.subarray(i, i + 8192));
  const body = JSON.stringify({
    message: `${expected_blob_sha === undefined ? "Add" : "Replace"} image: ${path}`,
    content: btoa(binary),
    branch,
    ...(expected_blob_sha === undefined ? {} : { sha: expected_blob_sha })
  });
  const response = await fetchForOperation(fetchImpl, url, { method: "PUT", headers: { ...headers, "content-type": "application/json" }, body, redirect: "manual", signal: AbortSignal.timeout(15_000) }, "GitHub upload failed");
  if (response.status !== (expected_blob_sha === undefined ? 201 : 200)) throw new ImageBridgeError(`GitHub upload failed: HTTP ${response.status}`);
  const result = await response.json();
  return { repo, branch, path, github_url: githubFileUrl(repo, /^[a-f0-9]{40}$/.test(result.commit?.sha ?? "") ? result.commit.sha : branch, path), commit_sha: result.commit?.sha ?? null, blob_sha: result.content?.sha ?? null, size_bytes: image.size_bytes, sha256: image.sha256, format: image.format };
}

export function githubToken(env) {
  const token = env.GITHUB_TOKEN;
  if (typeof token !== "string" || !token.startsWith("github_pat_") || /\s/.test(token)) throw new ImageBridgeError("GitHub fine-grained PAT is not configured");
  return token;
}
