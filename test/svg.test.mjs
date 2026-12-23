import test from "node:test";
import assert from "node:assert/strict";
import { detectFormat } from "../src/formats.mjs";
import { readImageBody } from "../src/inspect.mjs";
import { imageDimensions } from "../src/metadata.mjs";
import { imageToMcpContent } from "../src/download.mjs";
import { convertImage } from "../src/convert.mjs";

const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- logo -->\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0"/></svg>';
const bytes = new TextEncoder().encode(svg);

test("SVG transfer preserves original bytes", async () => {
  const image = await readImageBody(new Response(bytes));
  assert.equal(image.format, "svg");
  assert.equal(image.mime_type, "image/svg+xml");
  assert.deepEqual(image.bytes, bytes);
});

test("SVG format identification rejects unrelated roots and DOCTYPE prologs", () => {
  for (const value of ['<html><svg xmlns="http://www.w3.org/2000/svg"/></html>', '<svg/>', '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"/>']) {
    assert.equal(detectFormat(new TextEncoder().encode(value)), null);
  }
});

test("SVG does not invoke Images binding or return MCP image content", async () => {
  const image = { format: "svg", bytes };
  let calls = 0;
  const env = { IMAGES: { info() { calls++; }, input() { calls++; } } };
  assert.deepEqual(await imageDimensions(image, env), {});
  await assert.rejects(convertImage(image, { format: "png" }, env), /SVG transformation/);
  assert.throws(() => imageToMcpContent(image), /metadata_only/);
  assert.equal(calls, 0);
});

test("SVG namespace must be an actual attribute", () => {
  const encode = value => new TextEncoder().encode(value);
  assert.equal(detectFormat(encode("<svg data-note=' xmlns=\"http://www.w3.org/2000/svg\" '/>")), null);
  assert.equal(detectFormat(encode("\uFEFF<svg xmlns='http://www.w3.org/2000/svg'/>")), "svg");
  assert.equal(detectFormat(encode(" ".repeat(8192) + svg)), null);
});
