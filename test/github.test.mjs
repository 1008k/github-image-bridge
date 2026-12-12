import { test } from "node:test";
import assert from "node:assert/strict";
import { validateDestination, uploadImageToGitHub, githubToken } from "../src/github.mjs";

const image = { bytes: new Uint8Array([137,80,78,71,13,10,26,10]), size_bytes: 8, sha256: "abc", format: "png" };
const options = { allowedOwners: "example-owner", repo: "example-owner/images", branch: "feature-image", token: "placeholder" };

test("保存先が未作成なら画像を追加する", async () => {
  const calls = [];
  const fetchImpl = async (url, request) => {
    calls.push({ url, request });
    return url.includes("/branches/") ? Response.json({name:"feature-image"}) : request.method === "PUT"
      ? Response.json({ content: { sha: "blob" }, commit: { sha: "commit" } }, { status: 201 })
      : new Response(null, { status: 404 });
  };
  const result = await uploadImageToGitHub(image, { ...options, path: "assets/images/example.png", fetchImpl });
  assert.equal(result.commit_sha, "commit");
  assert.equal(result.path, "assets/images/example.png");
  assert.match(calls[2].url, /repos\/example-owner\/images\/contents\/assets\/images\/example.png/);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(({request}) => request.signal instanceof AbortSignal));
  assert.equal(JSON.parse(calls[2].request.body).content, "iVBORw0KGgo=");
});

test("既存画像の上書きを拒否する", async () => {
  let calls = 0;
  await assert.rejects(uploadImageToGitHub(image, { ...options, path: "articles/example.png", fetchImpl: async (url) => { calls++; return url.includes("/branches/") ? Response.json({ name: "feature-image" }) : Response.json({ sha: "existing" }); } }), /already exists/);
  assert.equal(calls, 2);
});

test("存在しないブランチへの転送を拒否する", async () => {
  let calls = 0;
  await assert.rejects(uploadImageToGitHub(image, { ...options, path: "articles/example.png", fetchImpl: async () => { calls++; return new Response(null,{status:404}); } }), /branch check failed/);
  assert.equal(calls, 1);
});

test("Fine-grained PATのみ受け付ける", () => {
  assert.equal(githubToken({GITHUB_TOKEN:"github_pat_test"}), "github_pat_test");
  for (const token of [undefined, "", "ghp_test", "github_pat_ test"]) assert.throws(() => githubToken({GITHUB_TOKEN:token}), /PAT/);
});

test("ドット付きディレクトリや高解像度サフィックスを含む正常なパスを許可する", () => {
  for (const path of [".wordpress-org/banner.png", ".github/assets/icon.png", "assets/v2.0/icon.png", "128x128@2x.png", "icons/128x128@2x.png", ".wordpress-org/icon@2x.png"]) {
    assert.doesNotThrow(() => validateDestination(image, { ...options, path }));
  }
});

test("不正な保存先・形式・ブランチ・Ownerは通信前に拒否する", async () => {
  const paths = ["../secret.png", "assets/../secret.png", "./icon.png", "assets/./icon.png", "/assets/icon.png", "assets//icon.png", "assets/icon.png/"];
  for (const [changes, message] of [
    ...paths.map(path => [{ path }, /Invalid image path/]),
    [{ path: "icons/icon@2x.webp" }, /does not match the file extension/],
    [{ branch: "" }, /Invalid GitHub branch/],
    [{ repo: "other/images" }, /owner is not allowed/],
    [{ allowedOwners: undefined }, /owner is not allowed/]
  ]) {
    let called = false;
    await assert.rejects(uploadImageToGitHub(image, {
      ...options, path: "articles/example.png", ...changes,
      fetchImpl: async () => { called = true; return new Response(null, { status: 500 }); }
    }), message);
    assert.equal(called, false);
  }
});

test("読み取り専用PATによるGitHubの書き込み拒否を伝える", async () => {
  const calls = [];
  await assert.rejects(uploadImageToGitHub(image, { ...options, path: "image.png", token: "github_pat_read_only", fetchImpl: async (url, request) => {
    calls.push(request);
    assert.equal(request.headers.authorization, "Bearer github_pat_read_only");
    return new Response(null, { status: url.includes("/branches/") ? 200 : request.method === "PUT" ? 403 : 404 });
  } }), /GitHub upload failed: HTTP 403/);
  assert.equal(calls.length, 3);
});
