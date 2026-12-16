import { test } from "node:test";
import assert from "node:assert/strict";
import { ImageBridgeError, publicErrorMessage, fetchForOperation, publicErrorDetails, publicToolError } from "../src/errors.mjs";

test("returns only explicitly authored operation errors", () => {
  assert.equal(publicErrorMessage(new ImageBridgeError("Invalid image path")), "Invalid image path");
  assert.equal(publicErrorMessage(new Error("upstream private details")), "Image operation failed");
  assert.equal(publicErrorMessage("upstream private details"), "Image operation failed");
});

test("network errors identify the operation without exposing upstream details", async () => {
  await assert.rejects(fetchForOperation(async () => { throw new Error("private URL and token"); }, "https://example.com", {}, "GitHub upload failed"), { message: "GitHub upload failed: network request failed or timed out" });
});

test("tool errors keep text and expose only safe machine-readable details", () => {
  const sha = "a".repeat(40);
  const error = new ImageBridgeError("Destination file already exists; refusing to overwrite", "FILE_EXISTS", { current_blob_sha: sha });
  assert.deepEqual(publicToolError(error), { isError: true, content: [{ type: "text", text: error.message + "\n" + JSON.stringify({ code: "FILE_EXISTS", current_blob_sha: sha }) }] });
  assert.deepEqual(publicErrorDetails(new Error("secret")), { code: "IMAGE_OPERATION_FAILED" });
  assert.deepEqual(publicErrorDetails(new ImageBridgeError("error", "FILE_EXISTS", { current_blob_sha: "secret", http_status: 999 })), { code: "FILE_EXISTS" });
});
