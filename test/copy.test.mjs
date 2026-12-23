import { test } from "node:test";
import assert from "node:assert/strict";
import { copyGithubImage } from "../src/copy.mjs";

test("コピーは元バイト列を保持し、Images Bindingを必要としない", async () => {
  const env = { GITHUB_ALLOWED_OWNERS: "example-owner", GITHUB_TOKEN: "github_pat_test" };
  const args = { repo: "example-owner/source", path: "logo.png", ref: "main", destination_repo: "example-owner/target", branch: "work", output_path: "logo.png" };
  const bytes = new Uint8Array([137,80,78,71,13,10,26,10]);
  let writes = 0;
  const deps = {
    download: async input => {
      assert.equal(input.repo, args.repo);
      return { bytes, format: "png", size_bytes: bytes.length };
    },
    upload: async (image, destination) => {
      writes++;
      assert.deepEqual(image.bytes, bytes);
      assert.match(image.sha256, /^[a-f0-9]{64}$/);
      assert.equal(destination.repo, args.destination_repo);
      assert.equal(destination.branch, args.branch);
      return { path: destination.path };
    }
  };
  await assert.rejects(copyGithubImage({ ...args, destination_repo: "other/target" }, env, deps), /owner/);
  await assert.rejects(copyGithubImage({ ...args, branch: undefined }, env, deps), /branch/);
  await assert.rejects(copyGithubImage({ ...args, destination_repo: args.repo, branch: args.ref }, env, deps), /different/);
  await assert.rejects(copyGithubImage({ ...args, output_path: "logo.webp" }, env, deps), /extension/);
  assert.equal(writes, 0);
  await copyGithubImage(args, env, deps);
  assert.equal(writes, 1);
});

test("SVG cross-repository copy preserves bytes without Images Binding", async () => {
  const env = { GITHUB_ALLOWED_OWNERS: "example-owner", GITHUB_TOKEN: "github_pat_test" };
  const args = { repo: "example-owner/source", path: "logo.svg", ref: "main", destination_repo: "example-owner/target", branch: "work", output_path: "logo.svg" };
  const bytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
  let writes = 0;
  const deps = {
    download: async () => ({ bytes, format: "svg", size_bytes: bytes.length }),
    upload: async (image, destination) => {
      writes++;
      assert.deepEqual(image.bytes, bytes);
      assert.equal(image.format, "svg");
      assert.equal(destination.repo, args.destination_repo);
      return { path: destination.path };
    }
  };
  await assert.rejects(copyGithubImage({ ...args, output_path: "logo.png" }, env, deps), /extension/);
  assert.equal(writes, 0);
  await copyGithubImage(args, env, deps);
  assert.equal(writes, 1);
});
