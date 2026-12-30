import { test } from "node:test";
import assert from "node:assert/strict";
import { canAccessMcp, authVersion, verifyAccessSecret, serverOrigin, authorizeApiToken, validateServerRequest } from "../src/authorization.mjs";

const env = { MCP_ACCESS_SECRET: "a".repeat(64), MCP_BASE_URL: "https://bridge.example.com" };

test("接続用シークレットを検証し、未設定・不正な入力を拒否する", async () => {
  assert.equal(await verifyAccessSecret(env.MCP_ACCESS_SECRET, env.MCP_ACCESS_SECRET), true);
  const password = "A1!z+&%#".repeat(5);
  assert.equal(await verifyAccessSecret(password, password), true);
  for (const invalid of ["a".repeat(31), "a".repeat(257), "a".repeat(32)+"\n", "a".repeat(32)+" "]) {
    assert.equal(await verifyAccessSecret(invalid, invalid), false);
    assert.equal(await authVersion({MCP_ACCESS_SECRET:invalid}), null);
  }
  for (const input of [undefined, "", "b".repeat(64), "a".repeat(63)]) assert.equal(await verifyAccessSecret(input, env.MCP_ACCESS_SECRET), false);
  assert.equal(await verifyAccessSecret(env.MCP_ACCESS_SECRET, undefined), false);
});

test("単一アクセススコープを許可し、旧スコープ・旧認証・秘密変更後のトークンを拒否する", async () => {
  const ctx = { props: { authVersion: await authVersion(env) }, auth: { scope: ["mcp:access"] } };
  assert.equal(await canAccessMcp(ctx, env), true);
  assert.equal(await canAccessMcp({...ctx, props:{login:"example-user"}}, env), false);
  for (const scope of [[], ["mcp:read"], ["mcp:write"], ["mcp:read", "mcp:write"], ["offline_access"]]) assert.equal(await canAccessMcp({...ctx, auth:{scope}}, env), false);
  assert.equal(await canAccessMcp({...ctx, auth:{scope:["mcp:access", "offline_access"]}}, env), true);
  const oldVersion = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("image-bridge-auth-v1:" + env.MCP_ACCESS_SECRET))).toString("hex");
  assert.equal(await canAccessMcp({...ctx, props:{authVersion:oldVersion}}, env), false);
  assert.equal(await canAccessMcp(ctx, {...env, MCP_ACCESS_SECRET:"b".repeat(64)}), false);
  assert.equal(await canAccessMcp(ctx, {}), false);
  assert.equal(await canAccessMcp({}, env), false);
});

test("サーバーURLはHTTPSのoriginのみ許可する", () => {
  assert.equal(serverOrigin(env), "https://bridge.example.com");
  for (const MCP_BASE_URL of [undefined, "http://bridge.example.com", "https://bridge.example.com/mcp", "https://user:pass@bridge.example.com", "https://bridge.example.com/?x=1"]) assert.equal(serverOrigin({ MCP_BASE_URL }), null);
});

test("固定APIトークンは明示設定時の /mcp に限定し、OAuthとは分離する", async () => {
  const token = "gib_" + "a".repeat(64);
  let attempts = 0;
  const settings = { ...env, MCP_API_TOKEN: token, AUTH_RATE_LIMIT: {
    async limit({ key }) { assert.equal(key, "api-token"); return { success: ++attempts < 5 }; }
  } };
  const request = (value, path = "/mcp") => new Request(env.MCP_BASE_URL + path, {
    headers: value ? { authorization: "Bearer " + value } : {}
  });
  assert.equal(await authorizeApiToken(request(token), settings), true);
  assert.equal(await authorizeApiToken(request(token, "/authorize"), settings), null);
  assert.equal(await authorizeApiToken(request(token, "/upload"), settings), null);
  assert.equal(await authorizeApiToken(request(null, "/mcp?token=" + token), settings), null);
  assert.equal(await authorizeApiToken(request("oauth-access-token"), settings), null);
  assert.equal(await authorizeApiToken(request(env.MCP_ACCESS_SECRET), settings), null);
  assert.equal(attempts, 0);
  for (const configured of [undefined, "invalid", "gib_" + "b".repeat(64)]) {
    assert.equal((await authorizeApiToken(request(token), {...settings, MCP_API_TOKEN: configured})).status, 401);
  }
  assert.equal((await authorizeApiToken(request("gib_invalid"), settings)).status, 401);
  assert.equal((await authorizeApiToken(request("gib_invalid"), settings)).status, 429);
  assert.equal(await authorizeApiToken(request(token), settings), true);
});

test("起動時設定チェックはOAUTH_KV欠落・空Owner・origin不一致を拒否する", () => {
  const validEnv = {
    ...env,
    GITHUB_ALLOWED_OWNERS: "example-owner",
    GITHUB_TOKEN: "github_pat_test",
    AUTH_RATE_LIMIT: { async limit() { return { success: true }; } },
    OAUTH_KV: {}
  };
  for (const broken of [
    { ...validEnv, OAUTH_KV: undefined },
    { ...validEnv, GITHUB_ALLOWED_OWNERS: " , " }
  ]) {
    const { response } = validateServerRequest(new Request(env.MCP_BASE_URL + "/health"), broken);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  const wrongOrigin = validateServerRequest(new Request("https://other.example.com/health"), validEnv);
  assert.equal(wrongOrigin.response.status, 400);
  assert.equal(wrongOrigin.response.headers.get("cache-control"), "no-store");
  assert.deepEqual(validateServerRequest(new Request(env.MCP_BASE_URL + "/health"), validEnv), { base: env.MCP_BASE_URL });
});
