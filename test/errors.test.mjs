import { test } from "node:test";
import assert from "node:assert/strict";
import { ImageBridgeError, publicErrorMessage } from "../src/errors.mjs";

test("returns only explicitly authored operation errors", () => {
  assert.equal(publicErrorMessage(new ImageBridgeError("Invalid image path")), "Invalid image path");
  assert.equal(publicErrorMessage(new Error("upstream private details")), "Image operation failed");
  assert.equal(publicErrorMessage("upstream private details"), "Image operation failed");
});
