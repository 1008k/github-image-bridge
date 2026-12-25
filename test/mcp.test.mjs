import { test } from "node:test";
import assert from "node:assert/strict";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { makeServer } from "../src/index.mjs";
import worker from "../src/oauth.mjs";

const env = {
  GITHUB_ALLOWED_OWNERS: "example-owner",
  GITHUB_TOKEN: "github_pat_test",
  MCP_BASE_URL: "https://bridge.example.com",
  MCP_ACCESS_SECRET: "a".repeat(64),
  IMAGES: { async info() { return { width: 32, height: 32 }; } }
};
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAV0lEQVR4nO2WwQoAIAhDXfT/v7wOdbagRkTbxYPgw4FDkAylinR6RNRegPOjuzXyDQwwYF81b5PzAwGyLHjfIgMMMOB+FuU5s6L3LTLgA8C4A92LLd+gAZ84C0Rr3iYoAAAAAElFTkSuQmCC", "base64");

async function rpc(method, params, serverEnv = env) {
  const response = await createMcpHandler(() => makeServer(serverEnv)).fetch(new Request("https://bridge.example.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  }));
  assert.equal(response.status, 200);
  const body = await response.text();
  const message = response.headers.get("content-type")?.includes("text/event-stream")
    ? body.split("\n").filter(line => line.startsWith("data:")).map(line => JSON.parse(line.slice(5))).find(value => value.id === 1)
    : JSON.parse(body);
  assert.ok(message);
  assert.equal(message.error, undefined, JSON.stringify(message.error));
  return message.result;
}

test("MCP tools retain compatible schemas, image content, grants and errors", async t => {
  const tools = (await rpc("tools/list", {})).tools;
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["download_github_image", "process_github_image", "upload_github_image"]);
  const withoutImages = (await rpc("tools/list", {}, { ...env, IMAGES: undefined })).tools;
  assert.deepEqual(withoutImages.map(tool => tool.name).sort(), tools.map(tool => tool.name).sort());
  const processInput = tools.find(tool => tool.name === "process_github_image").inputSchema;
  assert.ok(!processInput.required.includes("transform"));
  assert.equal(processInput.properties.format, undefined);
  assert.deepEqual(processInput.properties.transform.required, ["format"]);
  assert.equal(tools.find(tool => tool.name === "download_github_image").outputSchema, undefined);
  assert.ok(tools.find(tool => tool.name === "upload_github_image").outputSchema);
  const input = { repo: "example-owner/images", path: "image.png", ref: "test/images" };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(String(url), "https://api.github.com/repos/example-owner/images/contents/image.png?ref=test%2Fimages");
    assert.equal(options.redirect, "manual");
    return new Response(png);
  });
  for (const metadata_only of [false, true]) {
    const result = await rpc("tools/call", { name: "download_github_image", arguments: { ...input, metadata_only } });
    assert.equal(result.isError, undefined);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    assert.equal(result.structuredContent.width, 32);
    assert.equal(result.structuredContent.height, 32);
    assert.equal(result.structuredContent.size_bytes, png.length);
    assert.equal(result.structuredContent.github_url, "https://github.com/example-owner/images/blob/test/images/image.png");
    assert.equal(result.content.length, metadata_only ? 1 : 2);
    if (!metadata_only) {
      assert.equal(result.content[1].mimeType, "image/png");
      assert.deepEqual(Buffer.from(result.content[1].data, "base64"), png);
    }
  }
  const destination = { repo: input.repo, path: input.path, branch: input.ref };
  const grant = await rpc("tools/call", { name: "upload_github_image", arguments: destination });
  assert.equal(grant.structuredContent.method, "PUT");
  assert.equal(grant.structuredContent.expires_in, 300);
  assert.equal(grant.structuredContent.github_url, undefined);
  assert.equal(grant.structuredContent.commit_sha, undefined);
  const failure = await rpc("tools/call", { name: "upload_github_image", arguments: { ...destination, path: "image.jpg", url: "https://example.test/image.png", transform: { format: "png" } } });
  assert.equal(failure.isError, true);
  assert.equal(JSON.parse(failure.content[0].text.split("\n").at(-1)).code, "EXT_MISMATCH");
});

test("MCP previews return image content without GitHub writes", async t => {
  const webp = Uint8Array.from([82,73,70,70,8,0,0,0,87,69,66,80,86,80,56,32]);
  const calls = [];
  const serverEnv = { ...env, IMAGES: {
    async info(stream) { const bytes = await new Response(stream).arrayBuffer(); return bytes.byteLength === png.length ? { width: 32, height: 32 } : { width: 16, height: 16 }; },
    input() { return { transform(options) { calls.push(options); return this; }, async output(options) { calls.push(options); return { response: () => new Response(webp) }; } }; }
  } };
  const input = { repo: "example-owner/images", path: "image.png", ref: "test/images" };
  let reads = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.method ?? "GET", "GET");
    assert.match(String(url), /\/contents\/image\.png\?/);
    reads++;
    return new Response(png);
  });
  const download = arguments_ => rpc("tools/call", { name: "download_github_image", arguments: arguments_ }, serverEnv);
  const preview = await download({ ...input, preview_width: 16 });
  assert.equal(preview.isError, undefined);
  assert.equal(preview.structuredContent.size_bytes, png.length);
  assert.deepEqual(preview.structuredContent.preview, { format: "webp", size_bytes: webp.length, width: 16, height: 16 });
  assert.deepEqual(calls, [{ width: 16, fit: "scale-down" }, { format: "image/webp", anim: false }]);
  assert.equal(preview.content[1].mimeType, "image/webp");
  assert.deepEqual(Buffer.from(preview.content[1].data, "base64"), Buffer.from(webp));
  assert.equal((await download({ ...input, preview_width: 16, metadata_only: true })).isError, true);
  assert.equal(reads, 1);
  const dry = await rpc("tools/call", { name: "process_github_image", arguments: { ...input, transform: { format: "webp" }, dry_run: true } }, serverEnv);
  assert.equal(dry.isError, undefined);
  assert.equal(dry.structuredContent.dry_run, true);
  assert.equal(dry.structuredContent.commit_sha, undefined);
  assert.equal(dry.structuredContent.converted_bytes, webp.length);
  assert.deepEqual(Buffer.from(dry.content[1].data, "base64"), Buffer.from(webp));
  assert.equal(reads, 2);
});

test("upload rejects simultaneous file and URL inputs", async () => {
  const result = await rpc("tools/call", { name: "upload_github_image", arguments: { repo: "example-owner/images", branch: "test/images", path: "image.png", file: { file_id: "test", download_url: "https://example.test/image.png" }, url: "https://example.test/image.png" } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /either file or url/);
});

test("Worker accepts fixed Bearer authentication only with a configured matching token", async () => {
  const token = "gib_" + "a".repeat(64);
  const settings = { ...env, MCP_API_TOKEN: token, AUTH_RATE_LIMIT: { async limit() { return { success: true }; } } };
  const request = (value, origin = env.MCP_BASE_URL) => new Request(origin + "/mcp", {
    method: "POST",
    headers: { authorization: "Bearer " + value, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-11-25" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
  });
  const response = await worker.fetch(request(token), settings, {});
  assert.equal(response.status, 200);
  const body = await response.text();
  const message = response.headers.get("content-type")?.includes("text/event-stream")
    ? body.split("\n").filter(line => line.startsWith("data:")).map(line => JSON.parse(line.slice(5))).find(value => value.id === 1)
    : JSON.parse(body);
  assert.deepEqual(message.result.tools.map(tool => tool.name).sort(), ["download_github_image", "process_github_image", "upload_github_image"]);
  assert.equal((await worker.fetch(request("gib_" + "b".repeat(64)), settings, {})).status, 401);
  assert.equal((await worker.fetch(request(token), { ...settings, MCP_API_TOKEN: undefined }, {})).status, 401);
  assert.equal((await worker.fetch(request(token, "https://other.example.com"), settings, {})).status, 400);
  assert.equal((await worker.fetch(request(token), { ...settings, GITHUB_TOKEN: undefined }, {})).status, 503);
});
