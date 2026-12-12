import { test } from "node:test";
import assert from "node:assert/strict";
import { canAccessMcp, authVersion, verifyAccessSecret, serverOrigin } from "../src/authorization.mjs";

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
