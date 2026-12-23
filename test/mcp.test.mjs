import { test } from "node:test";
import assert from "node:assert/strict";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { makeServer } from "../src/index.mjs";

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
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["download_github_image", "import_github_image", "transform_github_image", "upload_github_image"]);
  const withoutImages = (await rpc("tools/list", {}, { ...env, IMAGES: undefined })).tools;
  assert.deepEqual(withoutImages.map(tool => tool.name).sort(), tools.map(tool => tool.name).sort());
  assert.ok(!tools.find(tool => tool.name === "transform_github_image").inputSchema.required.includes("format"));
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
  const failure = await rpc("tools/call", { name: "import_github_image", arguments: { ...destination, path: "image.jpg", url: "https://example.test/image.png", transform: { format: "png" } } });
  assert.equal(failure.isError, true);
  assert.equal(JSON.parse(failure.content[0].text.split("\n").at(-1)).code, "EXT_MISMATCH");
});
