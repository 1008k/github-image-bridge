import { test } from "node:test";
import assert from "node:assert/strict";
import { uploadGithubImage } from "../src/upload.mjs";

const url = "https://files.example.test/image.png";
const env = { GITHUB_ALLOWED_OWNERS: "example-owner", GITHUB_TOKEN: "github_pat_test" };
const destination = { url, repo: "example-owner/markdown", branch: "feature/image", path: "images/example.png" };
const image = { format: "png", bytes: new Uint8Array([1]), size_bytes: 1, sha256: "hash" };

test("正しい転送先では検証・画像取得・アップロードの順に実行する", async () => {
  const calls = [];
  const result = await uploadGithubImage(destination, env, {
    read: async (input) => { calls.push("read"); assert.equal(input, url); return image; },

    upload: async (value, opts) => { calls.push("upload"); assert.equal(value, image); assert.equal(opts.token, "github_pat_test"); return { commit_sha: "abc" }; }
  });
  assert.deepEqual(calls, ["read", "upload"]);
  assert.equal(result.commit_sha, "abc");
});

test("不正な転送先や権限不足は外部処理を呼ばずに拒否する", async () => {
  const calls = [];
  const deps = {
    read: async () => { calls.push("read"); },

    upload: async () => { calls.push("upload"); }
  };
  for (const changes of [{ repo: "other/markdown" }, { branch: "" }, { path: "../example.png" }]) {
    await assert.rejects(uploadGithubImage({ ...destination, ...changes }, env, deps));
  }
  for (const changes of [{ GITHUB_TOKEN: undefined }] ) {
    await assert.rejects(uploadGithubImage(destination, { ...env, ...changes }, deps));
  }
  assert.deepEqual(calls, []);
});

test("画像取得に失敗した場合はアップロードを行わない", async () => {
  const calls = [];
  await assert.rejects(uploadGithubImage(destination, env, {
    read: async () => { calls.push("read"); throw new Error("画像取得失敗"); },

    upload: async () => { calls.push("upload"); }
  }), /画像取得失敗/);
  assert.deepEqual(calls, ["read"]);
});

test("追加前に変換し、最終画像だけを保存する", async () => {
  const calls = [];
  const bytes = Uint8Array.from([82,73,70,70,8,0,0,0,87,69,66,80,86,80,56,32]);
  const handle = {
    transform(options) { calls.push("transform"); assert.deepEqual(options, { width: 1200 }); return this; },
    async output(options) { assert.deepEqual(options, { format: "image/webp", quality: 85 }); return { response: () => new Response(bytes) }; }
  };
  const result = await uploadGithubImage({ ...destination, path: "image.webp", transform: { format: "webp", width: 1200, quality: 85 } }, {
    ...env, IMAGES: { input() { calls.push("input"); return handle; } }
  }, {
    read: async (value, options) => { calls.push("read"); assert.equal(value, url); assert.equal(options.maxBytes, 20_000_000); return { ...image, size_bytes: 100 }; },
    upload: async (value, options) => { calls.push("upload"); assert.deepEqual(value.bytes, bytes); assert.equal(options.path, "image.webp"); return { commit_sha: "abc" }; }
  });
  assert.deepEqual(calls, ["read", "input", "transform", "upload"]);
  assert.equal(result.original_bytes, 100);
  assert.equal(result.converted_bytes, bytes.length);
});

test("変換設定不正・権限不足・変換失敗時に保存しない", async () => {
  const input = { ...destination, path: "image.webp", transform: { format: "webp" } };
  const deps = { read: async () => assert.fail("取得しない"), upload: async () => assert.fail("保存しない") };
  const configured = { ...env, IMAGES: { input() { throw new Error("conversion failed"); } } };
  await assert.rejects(uploadGithubImage(input, env, deps), /binding/);
  await assert.rejects(uploadGithubImage(input, { ...configured, GITHUB_TOKEN: undefined }, deps), /PAT/);
  await assert.rejects(uploadGithubImage({ ...input, path: "image.png" }, configured, deps), /extension/);
  await assert.rejects(uploadGithubImage(input, configured, { ...deps, read: async () => image }), /Image transformation failed/);
});

test("追加・変換付き追加の置換SHAを保存処理へ渡す",async()=>{
  const sha="a".repeat(40);
  await uploadGithubImage({...destination,expected_blob_sha:sha},env,{
    read:async()=>image,
    upload:async(value,options)=>assert.equal(options.expected_blob_sha,sha)
  });
  await assert.rejects(uploadGithubImage({...destination,expected_blob_sha:"bad"},env,{read:async()=>assert.fail("取得しない")}),/SHA/);
});

test("returns dimensions of the saved bytes, not requested dimensions", async () => {
  const result = await uploadGithubImage(destination, { ...env, IMAGES: {
    async info(stream) {
      assert.deepEqual(new Uint8Array(await new Response(stream).arrayBuffer()), image.bytes);
      return { width: 42, height: 17 };
    }
  } }, { read: async () => image, upload: async () => ({ commit_sha: "abc" }) });
  assert.deepEqual(result, { commit_sha: "abc", width: 42, height: 17 });
});

test("metadata inspection runs concurrently with the write", { timeout: 2000 }, async () => {
  let release;
  const inspectionStarted = new Promise(resolve => { release = resolve; });
  const result = await uploadGithubImage(destination, { ...env, IMAGES: {
    async info() { release(); return { width: 42, height: 17 }; }
  } }, {
    read: async () => image,
    upload: async () => { await inspectionStarted; return { commit_sha: "abc" }; }
  });
  assert.deepEqual(result, { commit_sha: "abc", width: 42, height: 17 });
});
