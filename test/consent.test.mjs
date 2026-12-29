import { test } from "node:test";
import assert from "node:assert/strict";
import pkg from "../package.json" with { type: "json" };
import { consentLanguage, consentHtml, consentHandler as defaultHandler } from "../src/consent.mjs";

const info = {clientName:"Example <client>",clientDomain:null,redirectHost:"example.test",redirectIsLoopback:false,scope:["mcp:access","offline_access"]};
const secret = "A1!z+&%#".repeat(5);
const request = (key, scopes = ["mcp:access"], decision = "approve") => new Request("https://bridge.example.test/authorize", {
  method:"POST",headers:{"accept-language":"ja-JP"},body:new URLSearchParams([["handle","old"],["decision",decision],["access_secret",key],...scopes.map(s=>["scope",s])])
});
function setup({limited=false,invalidHandle=false}={}) {
  const calls = [];
  const authRequest = {scope:info.scope};
  const env = {MCP_ACCESS_SECRET:secret, AUTH_RATE_LIMIT:{limit:async()=>({success:!limited})}, OAUTH_PROVIDER:{
    approveConsent:async(req,handle,options)=>{
      calls.push(["approve",handle,options]);
      if(invalidHandle) throw new Error("invalid handle");
      return {request:{...authRequest,scope:options?.scope??authRequest.scope},headers:new Headers()};
    },
    describeConsent:async()=>info,
    beginConsent:async()=>({handle:"new",headers:new Headers({"Set-Cookie":"__Host-consent=new; Secure; Path=/; HttpOnly","X-Frame-Options":"DENY"})}),
    completeAuthorization:async options=>{calls.push(["complete",options]);return {redirectTo:"https://example.test/callback"};},
    denyConsent:async()=>({headers:new Headers({Location:"https://example.test/cancel"})})
  }};
  return {env,calls};
}
test("ヘルスチェックは現在のバージョンをJSONで返す",async()=>{
  const res=await defaultHandler.fetch(new Request("https://bridge.example.test/health"),{});
  assert.equal(res.status,200);
  assert.match(res.headers.get("content-type"),/^application\/json/);
  assert.equal(res.headers.get("cache-control"),"no-store");
  assert.deepEqual(await res.json(),{status:"ok",version:pkg.version});
});
test("ブラウザーの言語設定に従い日英表示する",()=>{
  assert.equal(consentLanguage(request(secret)),"ja");
  assert.equal(consentLanguage(new Request("https://example.test",{headers:{"accept-language":"en;q=0.8,ja;q=0.4"}})),"en");
  assert.equal(consentLanguage(new Request("https://example.test")),"en");
  const html=consentHtml(info,"handle","ja",{selected:["mcp:access"]});
  assert.match(html,/接続キー/);
  assert.match(html,/Example &#60;client&#62;/);
  assert.match(html,/name="scope" value="mcp:access"/);
  assert.doesNotMatch(html,/value="offline_access" checked/);
  assert.match(consentHtml(info,"handle","en"),/Connection key/);
});
test("誤入力時は新しい同意ハンドルと選択状態を返し認可しない",async()=>{
  const {env,calls}=setup();
  const res=await defaultHandler.fetch(request("b".repeat(64)),env);
  assert.equal(res.status,400);
  assert.equal(res.headers.get("cache-control"),"no-store");
  assert.equal(res.headers.get("x-frame-options"),"DENY");
  assert.equal(res.headers.get("x-content-type-options"),"nosniff");
  assert.equal(res.headers.get("content-security-policy"),"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  assert.match(res.headers.get("set-cookie"),/__Host-consent=new/);
  const html=await res.text();
  assert.match(html,/value="new"/);
  assert.match(html,/接続キーが正しくありません/);
  assert.doesNotMatch(html,/value="offline_access" checked/);
  assert.ok(!html.includes(secret)&&!html.includes("b".repeat(64)));
  assert.deepEqual(calls,[["approve","old",undefined]]);
});
test("正しいキーと必須権限が揃う場合のみ認可を完了する",async()=>{
  const {env,calls}=setup();
  const res=await defaultHandler.fetch(request(secret),env);
  assert.equal(res.status,302);
  assert.deepEqual(calls[0][2],{scope:["mcp:access"]});
  assert.equal(calls[1][0],"complete");
  assert.deepEqual(calls[1][1].scope,["mcp:access"]);
  assert.ok(!JSON.stringify(calls[1]).includes(secret));
});
test("試行制限・必須権限不足・不正ハンドルでは認可しない",async()=>{
  const limited=setup({limited:true});
  assert.equal((await defaultHandler.fetch(request(secret),limited.env)).status,429);
  assert.deepEqual(limited.calls,[]);
  const missing=setup();
  assert.equal((await defaultHandler.fetch(request(secret,[]),missing.env)).status,400);
  assert.ok(!missing.calls.some(c=>c[0]==="complete"));
  const invalid=setup({invalidHandle:true});
  await assert.rejects(defaultHandler.fetch(request("b".repeat(64)),invalid.env),/invalid handle/);
  assert.ok(!invalid.calls.some(c=>c[0]==="complete"));
});
test("キャンセルにはキー入力が不要",async()=>{
  const {env,calls}=setup();
  assert.equal((await defaultHandler.fetch(request("",[],"deny"),env)).status,302);
  assert.deepEqual(calls,[]);
});

test("旧スコープをフォームに追加しても認可に含めない",async()=>{
  const {env,calls}=setup();
  const res=await defaultHandler.fetch(request(secret,["mcp:access","mcp:read","mcp:write","offline_access"]),env);
  assert.equal(res.status,302);
  assert.deepEqual(calls[1][1].scope,["mcp:access","offline_access"]);
});

test("404応答は言語設定に従い、charsetとcache-controlを返す",async()=>{
  const ja=await defaultHandler.fetch(new Request("https://bridge.example.test/missing",{headers:{"accept-language":"ja-JP"}}),{});
  assert.equal(ja.status,404);
  assert.equal(ja.headers.get("content-type"),"text/plain; charset=utf-8");
  assert.equal(ja.headers.get("cache-control"),"no-store");
  assert.equal(await ja.text(),"見つかりません");

  const en=await defaultHandler.fetch(new Request("https://bridge.example.test/missing",{headers:{"accept-language":"en"}}),{});
  assert.equal(en.status,404);
  assert.equal(en.headers.get("content-type"),"text/plain; charset=utf-8");
  assert.equal(en.headers.get("cache-control"),"no-store");
  assert.equal(await en.text(),"Not found");
});
