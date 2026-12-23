import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { downloadGithubImage, imageToMcpContent, imageMetadata } from "../src/download.mjs";

const env = { GITHUB_ALLOWED_OWNERS: "example-owner", GITHUB_TOKEN: "github_pat_test" };
const input = { repo: "example-owner/images", path: "assets/icon@2x.png" };
const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);

test("Raw APIで画像をバイナリのまま取得し、MCP画像を返す", async () => {
  const image = await downloadGithubImage(input, env, {

    fetchImpl: async (url, options) => {
      assert.equal(url, "https://api.github.com/repos/example-owner/images/contents/assets/icon%402x.png");
      assert.equal(options.headers.accept, "application/vnd.github.raw+json");
      assert.equal(options.headers.authorization, "Bearer github_pat_test");
      assert.equal(options.redirect, "manual");
      return new Response(png);
    }
  });
  assert.equal(image.format, "png");
  assert.deepEqual(image.bytes, png);
  const output = imageToMcpContent(image);
  assert.equal(output.type, "image");
  assert.equal(output.mimeType, "image/png");
  assert.deepEqual(Uint8Array.from(atob(output.data), char => char.charCodeAt(0)), png);
});

test("2MBを超えるPNGを省略せずに取得できる", async () => {
  const bytes = new Uint8Array(2_200_000);
  bytes.set(png);
  const result = await downloadGithubImage({ ...input, ref: "feature/icons" }, env, {

    fetchImpl: async url => {
      assert.match(url, /\?ref=feature%2Ficons$/);
      return new Response(bytes);
    }
  });
  assert.equal(result.size_bytes, bytes.length);
  assert.deepEqual(result.bytes, bytes);
  const content = imageToMcpContent(result);
  assert.equal(content.mimeType, "image/png");
  assert.equal(content.data.length, 4 * Math.ceil(bytes.length / 3));
  assert.deepEqual(Uint8Array.from(atob(content.data), char => char.charCodeAt(0)), bytes);
});

test("未許可Owner・不正パス・不正refは認証前に拒否する", async () => {
  let called = false;
  for (const params of [
    { ...input, repo: "other/images" },
    { ...input, path: "../image.png" },
    { ...input, path: "images/data.txt" },
    { ...input, ref: "../../main" }
  ]) {
    await assert.rejects(downloadGithubImage(params, env, {fetchImpl: async () => { called = true; }}));
  }
  assert.equal(called, false);
});

test("画像形式の不一致・取得失敗・サイズ超過を拒否する", async () => {

  await assert.rejects(downloadGithubImage(input, env, {
    fetchImpl: async () => new Response("not image")
  }), /Unsupported image format/);
  await assert.rejects(downloadGithubImage(input, env, {
    fetchImpl: async () => new Response(Uint8Array.from([255, 216, 255]), { status: 200 })
  }), /does not match the file extension/);
  await assert.rejects(downloadGithubImage(input, env, {
    fetchImpl: async () => new Response(null, { status: 302 })
  }), /HTTP 302/);
  await assert.rejects(downloadGithubImage(input, env, {
    fetchImpl: async () => new Response(png), maxBytes: 10
  }), /size limit/);
});

test("メタデータには画像バイトを含めず実データのSHA-256を返す", async () => {
  const image = await downloadGithubImage(input, env, { fetchImpl: async () => new Response(png) });
  const metadata = await imageMetadata(image);
  assert.deepEqual(Object.keys(metadata).sort(), ["blob_sha", "format", "sha256", "size_bytes"]);
  assert.equal(metadata.size_bytes, png.length);
  const expected = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", png)), b => b.toString(16).padStart(2, "0")).join("");
  assert.equal(metadata.sha256, expected);
  assert.equal(metadata.blob_sha, createHash("sha1").update(`blob ${png.length}\0`).update(png).digest("hex"));
});

test("file links use explicit refs or the actual default branch and remain optional", async () => {
  for (const [ref, defaultBranch, expected] of [
    ["feature/icons", null, "feature/icons"], [undefined, "trunk", "trunk"], [undefined, null, null]
  ]) {
    const image = await downloadGithubImage({ ...input, ref }, env, {
      includeFileUrl: true,
      fetchImpl: async url => url.includes("/contents/") ? new Response(png) :
        defaultBranch ? Response.json({ default_branch: defaultBranch }) : new Response(null, { status: 403 })
    });
    assert.deepEqual(image.bytes, png);
    assert.equal(image.github_url, expected ? "https://github.com/example-owner/images/blob/" + expected + "/assets/icon%402x.png" : undefined);
  }
});

test("SVG larger than the identification prefix is downloaded intact", async () => {
  const bytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><!--' + "x".repeat(100_000) + '--></svg>');
  const image = await downloadGithubImage({ ...input, path: "assets/icon.svg" }, env, { fetchImpl: async () => new Response(bytes) });
  assert.equal(image.format, "svg");
  assert.deepEqual(image.bytes, bytes);
  assert.equal((await imageMetadata(image)).size_bytes, bytes.length);
});
