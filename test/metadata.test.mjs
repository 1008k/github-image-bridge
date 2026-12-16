import { test } from "node:test";
import assert from "node:assert/strict";
import { imageDimensions } from "../src/metadata.mjs";
const image = { bytes: new Uint8Array([1, 2, 3]) };

test("reads only valid dimensions from the actual image bytes", async () => {
  const result = await imageDimensions(image, { IMAGES: { async info(stream) {
    assert.deepEqual(new Uint8Array(await new Response(stream).arrayBuffer()), image.bytes);
    return { width: 1200, height: 630, format: "image/webp", fileSize: 3, extra: "ignored" };
  } } });
  assert.deepEqual(result, { width: 1200, height: 630 });
});

test("omits unavailable, invalid, failed or timed-out metadata", async () => {
  for (const env of [{}, { IMAGES: {} },
    { get IMAGES() { throw new Error("Unavailable binding"); } },
    { IMAGES: { info: async () => ({ width: 0, height: 42 }) } },
    { IMAGES: { info: async () => ({ width: "1200", height: 630 }) } },
    { IMAGES: { info: async () => { throw new Error("private upstream detail"); } } },
    { IMAGES: { info: async () => new Promise(() => {}) } }
  ]) assert.deepEqual(await imageDimensions(image, env, 5), {});
});
