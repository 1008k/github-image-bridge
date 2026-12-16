import { test } from "node:test";
import assert from "node:assert/strict";
import { ImageBridgeError, publicErrorMessage, fetchForOperation } from "../src/errors.mjs";

test("returns only explicitly authored operation errors", () => {
  assert.equal(publicErrorMessage(new ImageBridgeError("Invalid image path")), "Invalid image path");
  assert.equal(publicErrorMessage(new Error("upstream private details")), "Image operation failed");
  assert.equal(publicErrorMessage("upstream private details"), "Image operation failed");
});

test("network errors identify the operation without exposing upstream details", async () => {
  await assert.rejects(fetchForOperation(async () => { throw new Error("private URL and token"); }, "https://example.com", {}, "GitHub upload failed"), { message: "GitHub upload failed: network request failed or timed out" });
});
