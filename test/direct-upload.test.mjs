import { test } from "node:test";
import assert from "node:assert/strict";
import { ImageBridgeError } from "../src/errors.mjs";
import { prepareUpload, handleDirectUpload } from "../src/direct-upload.mjs";

const now = 1_800_000_000_000;
const env = {
  MCP_BASE_URL: "https://bridge.example.test",
  MCP_ACCESS_SECRET: "a".repeat(64),
  GITHUB_TOKEN: "github_pat_test",
  GITHUB_ALLOWED_OWNERS: "example-owner",
  AUTH_RATE_LIMIT: { limit: async () => ({ success: true }) }
};
const destination = { repo: "example-owner/images", branch: "feature/images", path: "image.png" };
const png = new Uint8Array([137,80,78,71,13,10,26,10]);
const request = (grant, body = png, extra = {}) => new Request(grant.upload_url, {
  method: "PUT", body, headers: { authorization: "Bearer " + grant.upload_token }, ...extra
});
const rejectSave = async () => assert.fail("Must not save");
const deps = { now: () => now, upload: rejectSave };

test("300秒の署名を発行し、認証情報はURLに含めず、直接PUTで指定先に保存する", async () => {
  const grant = await prepareUpload(destination, env, now);
  assert.equal(grant.upload_url, env.MCP_BASE_URL + "/upload");
  assert.equal(grant.expires_in, 300);
  assert.equal(grant.max_bytes, 5_000_000);
  assert.equal(grant.method, "PUT");
  let saved = false;
  const res = await handleDirectUpload(request(grant), env, {
    now: () => now, upload: async (image, opts) => {
      saved = true;
      assert.deepEqual(image.bytes, png);
      assert.equal(image.format, "png");
      assert.equal(opts.repo, destination.repo);
      assert.equal(opts.branch, destination.branch);
      assert.equal(opts.path, destination.path);
      return { commit_sha: "commit" };
    }
  });
  assert.equal(saved, true);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { commit_sha: "commit" });
  const lowercase = await handleDirectUpload(request(grant, png, { headers: { authorization: "bearer " + grant.upload_token } }), env, {
    now: () => now, upload: async () => ({ commit_sha: "commit-lower" })
  });
  assert.equal(lowercase.status, 200);
  assert.deepEqual(await lowercase.json(), { commit_sha: "commit-lower" });
});

test("期限切れ・署名改ざん・認証情報の変更を拒否する", async () => {
  const grant = await prepareUpload(destination, env, now);
  const [payload, signature] = grant.upload_token.split(".");
  const changed = { ...grant, upload_token: (payload[0] === "A" ? "B" : "A") + payload.slice(1) + "." + signature };
  for (const [g, e, t] of [
    [grant, env, now + 300_000],
    [changed, env, now],
    [grant, { ...env, MCP_ACCESS_SECRET: "b".repeat(64) }, now],
    [grant, { ...env, GITHUB_TOKEN: "github_pat_changed" }, now],
    [grant, { ...env, MCP_BASE_URL: "https://other.example.test" }, now],
    [{ ...grant, upload_token: "" }, env, now]
  ]) {
    const res = await handleDirectUpload(request(g), e, { ...deps, now: () => t });
    assert.equal(res.status, 401);
  }
});

test("不正な保存先・不正な形式・サイズ超過・メソッド・レート制限を拒否する", async () => {
  await assert.rejects(prepareUpload({ ...destination, repo: "other/images" }, env, now), /owner/);
  await assert.rejects(prepareUpload({ ...destination, path: "../image.png" }, env, now), /path/);
  await assert.rejects(prepareUpload({ ...destination, expected_blob_sha: "bad" }, env, now), /SHA/);
  const grant = await prepareUpload(destination, env, now);
  for (const [body, status] of [["not an image", 400], [new Uint8Array(5_000_001), 413]]) {
    const res = await handleDirectUpload(request(grant, body), env, deps);
    assert.equal(res.status, status);
  }
  assert.equal((await handleDirectUpload(new Request(grant.upload_url), env, deps)).status, 405);
  assert.equal((await handleDirectUpload(request(grant), { ...env, AUTH_RATE_LIMIT: { limit: async () => ({ success: false }) } }, deps)).status, 429);
  assert.equal((await handleDirectUpload(request(grant), { ...env, GITHUB_ALLOWED_OWNERS: "other" }, deps)).status, 400);
});

test("変換と置換の条件を署名で固定し、共通の保存処理へ渡す", async () => {
  const webp = Uint8Array.from([82,73,70,70,8,0,0,0,87,69,66,80,86,80,56,32]);
  const sha = "a".repeat(40);
  const configured = { ...env, IMAGES: { input() { return {
    transform(options) { assert.deepEqual(options, { width: 1200 }); return this; },
    async output(options) { assert.deepEqual(options, { format: "image/webp" }); return { response: () => new Response(webp) }; }
  }; } } };
  const grant = await prepareUpload({ ...destination, path: "image.webp", expected_blob_sha: sha, transform: { format: "webp", width: 1200 } }, configured, now);
  assert.equal(grant.max_bytes, 20_000_000);
  const res = await handleDirectUpload(request(grant), configured, {
    now: () => now, upload: async (image, opts) => {
      assert.deepEqual(image.bytes, webp);
      assert.equal(opts.path, "image.webp");
      assert.equal(opts.expected_blob_sha, sha);
      return { commit_sha: "commit" };
    }
  });
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.equal(result.original_bytes, png.length);
  assert.equal(result.converted_bytes, webp.length);
});

test("受信中に期限切れになった場合は保存しない", async () => {
  const grant = await prepareUpload(destination, env, now);
  let calls = 0;
  const res = await handleDirectUpload(request(grant), env, { ...deps, now: () => calls++ === 0 ? now : now + 300_000 });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /expired/);
});

test("受信が停止しても認証期限に達したら中断する", { timeout: 2000 }, async () => {
  const grant = await prepareUpload(destination, env, now);
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) { controller.enqueue(png); },
    cancel() { cancelled = true; }
  });
  const keepAlive = setInterval(() => {}, 100);
  try {
    const res = await handleDirectUpload(request(grant, body, { duplex: "half" }), env, {
      ...deps, now: () => now + 299_950
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /expired/);
    assert.equal(cancelled, true);
  } finally { clearInterval(keepAlive); }
});

test("direct PUT returns saved metadata only after a successful write", async () => {
  const configured = { ...env, IMAGES: { async info(stream) {
    assert.deepEqual(new Uint8Array(await new Response(stream).arrayBuffer()), png);
    return { width: 48, height: 32 };
  } } };
  const grant = await prepareUpload(destination, configured, now);
  assert.equal(grant.github_url, undefined);
  assert.equal(grant.width, undefined);
  const github_url = "https://github.com/example-owner/images/blob/feature/images/image.png";
  const res = await handleDirectUpload(request(grant), configured, {
    now: () => now, upload: async () => ({ commit_sha: "commit", github_url })
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { commit_sha: "commit", github_url, width: 48, height: 32 });
});

test("direct PUT distinguishes conflict, upstream and timeout errors", async () => {
  const grant = await prepareUpload(destination, env, now);
  for (const [code, upstream, status] of [
    ["FILE_EXISTS", undefined, 409], ["SHA_MISMATCH", undefined, 409],
    ["GITHUB_WRITE_FAILED", 409, 409], ["GITHUB_WRITE_UNKNOWN", 503, 502],
    ["GITHUB_WRITE_UNKNOWN", 504, 504], ["GITHUB_WRITE_UNKNOWN", 408, 504],
    ["GITHUB_WRITE_UNKNOWN", undefined, 502], ["GITHUB_TREE_FAILED", undefined, 502],
    ["NETWORK_TIMEOUT", undefined, 504],
    ["GITHUB_BRANCH_FAILED", 503, 502], ["TRANSFORM_FAILED", undefined, 502]
  ]) {
    const res = await handleDirectUpload(request(grant), env, {
      now: () => now, upload: async () => { throw new ImageBridgeError("Operation failed", code, { http_status: upstream }); }
    });
    assert.equal(res.status, status);
    assert.equal((await res.json()).code, code);
  }
});

test("direct PUT reports a known write deadline expiry as 504 without losing the unknown outcome", async () => {
  const grant = await prepareUpload(destination, env, now);
  const res = await handleDirectUpload(request(grant), env, {
    now: () => now, upload: async () => { throw new ImageBridgeError("Write outcome unknown", "GITHUB_WRITE_UNKNOWN", { timed_out: true }); }
  });
  assert.equal(res.status, 504);
  assert.equal((await res.json()).code, "GITHUB_WRITE_UNKNOWN");
});

test("direct PUT binds the commit message to its signed grant", async () => {
  const commit_message = "Update image asset";
  const grant = await prepareUpload({ ...destination, commit_message }, env, now);
  const [payload, signature] = grant.upload_token.split(".");
  const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  decoded.destination.commit_message = "Tampered";
  const changed = { ...grant, upload_token: Buffer.from(JSON.stringify(decoded)).toString("base64url") + "." + signature };
  assert.equal((await handleDirectUpload(request(changed), env, deps)).status, 401);
  assert.equal((await handleDirectUpload(request(grant), env, { now: () => now, upload: async (_, options) => {
    assert.equal(options.commit_message, commit_message);
    return { commit_sha: "commit" };
  } })).status, 200);
  await assert.rejects(prepareUpload({ ...destination, commit_message: " " }, env, now), /Invalid commit message/);
});
