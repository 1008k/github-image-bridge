import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { inspectImage } from "../src/inspect.mjs";
globalThis.crypto ??= webcrypto;
const bytes = new Uint8Array([82,73,70,70,8,0,0,0,87,69,66,80,86,80,56,32,0,0]);
const url = "https://files.example.test/download";
const download = async () => new Response(bytes, { status: 200 });

test("公開HTTPSホストから画像を取得し、検証結果を返す", async () => {
  const result = await inspectImage("https://another.example.test/image.webp", { fetchImpl: download });
  assert.equal(result.format, "webp");
  assert.equal(result.mime_type, "image/webp");
  assert.equal(result.size_bytes, bytes.length);
  assert.equal(result.signature_valid, true);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
});

test("対応外の画像形式を拒否する", async () => {
  await assert.rejects(inspectImage(url, { fetchImpl: async () => new Response(new Uint8Array([1,2,3,4])) }), /Unsupported image format/);
});

test("リダイレクトを拒否する", async () => {
  await assert.rejects(inspectImage(url, {
    fetchImpl: async () => new Response(null, { status: 302, headers: { location: "https://files.example.test/next" } })
  }), /redirect refused/);
});

test("サイズ上限を適用し、ストリームの超過時は読み込みを中止する", async () => {
  await assert.rejects(inspectImage(url, {
    fetchImpl: async () => new Response(bytes, { headers: { "content-length": String(bytes.length) } }),
    maxBytes: 12
  }), /size limit/);
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.subarray(0, 10));
      controller.enqueue(bytes.subarray(10));
    },
    cancel() { cancelled = true; }
  });
  await assert.rejects(inspectImage(url, {
    maxBytes: 12,
    fetchImpl: async () => new Response(body)
  }), /size limit/);
  assert.equal(cancelled, true);
});

test("不正・内部宛てのURLは通信前に拒否する", async () => {
  const hosts = ["localhost", "app.localhost", "example.local", "example.internal", "127.0.0.1", "[::1]", "169.254.169.254", "2130706433", "localhost.", "app.localhost.", "example.local.", "example.internal.", "127.0.0.1.", "local", "internal", "home.arpa", "router.home.arpa", "router.home.arpa."];
  for (const url of [
    "not a url", "http://files.example.test/download", "https://user:pass@example.test/file", "https://example.test:8443/file",
    ...hosts.map(host => `https://${host}/image`)
  ]) {
    let called = false;
    await assert.rejects(inspectImage(url, {
      fetchImpl: async () => { called = true; return new Response(bytes); }
    }), undefined, url);
    assert.equal(called, false, url);
  }
});

test("取得失敗時に署名付きURLをエラーへ出さない", async () => {
  const url = "https://example.test/image.png?secret=example";
  await assert.rejects(inspectImage(url, {
    fetchImpl: async () => { throw new Error(url); }
  }), error => error.message === "Image download failed");
  await assert.rejects(inspectImage("invalid?secret=example"), error => error.message === "Invalid file URL");
});

test("body read failures omit upstream details", async () => {
  await assert.rejects(inspectImage(url, {
    fetchImpl: async () => new Response(new ReadableStream({
      start(controller) { controller.error(new Error("private signed URL")); }
    }))
  }), { message: "Image download body read failed" });
});
