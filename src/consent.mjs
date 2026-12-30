import { authVersion, verifyAccessSecret } from "./authorization.mjs";
import pkg from "../package.json" with { type: "json" };

const escape = (s) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const messages = {
  ja: {
    title: "接続を許可しますか？", client: "クライアント", unknown: "未確認のクライアント", redirect: "リダイレクト先",
    loopback: "認可結果はこのコンピューター上のアプリに送信されます。",
    key: "接続キー", hint: "このGitHub Image Bridgeに設定した接続キー（MCP_ACCESS_SECRET）を入力してください。GitHubのPATではありません。",
    scopes: "アクセス権限", access: "GitHub Image Bridgeを利用する（GitHubの操作権限はPATに従います）", offline: "再接続せずに利用を続ける",
    connect: "接続する", cancel: "キャンセル", invalid: "接続キーが正しくありません。確認して再入力してください。",
    limited: "認証試行が多すぎます。時間をおいて再試行してください。", required: "アクセス権限は必須です。",
    restart: "接続をやり直してください。", error: "OAuthリクエストが不正です。",
    notFound: "見つかりません"
  },
  en: {
    title: "Allow this connection?", client: "Client", unknown: "Unverified client", redirect: "Redirect destination",
    loopback: "The authorization result will be sent to an app on this computer.",
    key: "Connection key", hint: "Enter the connection key (MCP_ACCESS_SECRET) configured for this GitHub Image Bridge instance, not your GitHub PAT.",
    scopes: "Permissions", access: "Access GitHub Image Bridge (GitHub permissions follow the PAT)", offline: "Stay connected without signing in again",
    connect: "Connect", cancel: "Cancel", invalid: "Incorrect connection key. Check it and try again.",
    limited: "Too many attempts. Wait a moment and try again.", required: "Access permission is required.",
    restart: "Start the connection again.", error: "Invalid OAuth request.",
    notFound: "Not found"
  }
};

export function consentLanguage(request) {
  const preferences = (request.headers.get("accept-language") ?? "").split(",").map(part => {
    const [tag, ...params] = part.trim().toLowerCase().split(";");
    const q = params.find(p => p.trim().startsWith("q="));
    return { tag: tag.split("-")[0], q: q ? Number(q.trim().slice(2)) : 1 };
  }).filter(x => x.q > 0 && (x.tag === "ja" || x.tag === "en")).sort((a,b) => b.q - a.q);
  return preferences[0]?.tag ?? "en";
}

export function consentHtml(info, handle, lang, {error, selected = info.scope} = {}) {
  const t = messages[lang];
  const scopes = ["mcp:access", ...info.scope.filter(x => x === "offline_access")];
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="no-referrer">
<title>GitHub Image Bridge — ${t.title}</title>
<style>
:root { font-family: system-ui, sans-serif; color-scheme: light dark; }
body { max-width: 32rem; margin: 0 auto; padding: clamp(1rem, 5vw, 3rem); line-height: 1.6; }
h1 { font-size: 1.5rem; line-height: 1.3; margin-bottom: .25rem; }
h2 { font-size: 1.125rem; font-weight: 500; margin-top: 0; }
p { overflow-wrap: anywhere; }
dl { font-size: .875rem; padding-block: .75rem; border-block: 1px solid light-dark(#d6dce2, #53616e); }
dt { font-weight: 600; }
dd { margin: 0 0 .5rem; overflow-wrap: anywhere; }
label { display: block; padding: .35rem 0; }
input[type="password"] { display: block; width: 100%; box-sizing: border-box; padding: .7rem; border: 1px solid light-dark(#7a8590,#9caab5); border-radius: .4rem; font: inherit; }
input[type="checkbox"] { margin-right: .5rem; accent-color: #1671bc; }
small { display: block; margin-block: .35rem 1rem; }
fieldset { border: 0; padding: 0; margin: 1.25rem 0; }
legend { font-weight: 600; padding: 0; }
.error { color: light-dark(#a11b1b,#ffaaaa); }
.actions { display: flex; gap: .75rem; flex-wrap: wrap; margin-top: 1.5rem; }
button { padding: .65rem 1.25rem; border: 1px solid light-dark(#186caa,#78bcf0); border-radius: .45rem; font: inherit; cursor: pointer; }
button[value="approve"] { background: light-dark(#186caa,#17649c); color: white; }
button[value="deny"] { background: transparent; color: inherit; border-color: light-dark(#7a8590,#9caab5); }
button:focus-visible, input:focus-visible { outline: 3px solid #e09d30; outline-offset: 3px; }
</style>
</head>
<body>
<main>
<h1>GitHub Image Bridge</h1>
<h2>${t.title}</h2>
<dl>
<dt>${t.client}</dt><dd>${escape(info.clientName)} — ${info.clientDomain ? escape(info.clientDomain) : t.unknown}</dd>
<dt>${t.redirect}</dt><dd>${escape(info.redirectHost)}</dd>
</dl>
${info.redirectIsLoopback ? `<p>${t.loopback}</p>` : ""}
<form method="post">
<input type="hidden" name="handle" value="${escape(handle)}">
<label for="access-secret">${t.key}</label>
<input id="access-secret" type="password" name="access_secret" required autocomplete="current-password" autocapitalize="none" spellcheck="false" minlength="32" maxlength="256" aria-describedby="key-hint${error ? " key-error" : ""}"${error ? ' aria-invalid="true" autofocus' : ""}>
<small id="key-hint">${t.hint}</small>
${error ? `<p id="key-error" class="error" role="alert">${t[error]}</p>` : ""}
<fieldset>
<legend>${t.scopes}</legend>
${scopes.map(x => x === "mcp:access" ? `<input type="hidden" name="scope" value="mcp:access"><label><input type="checkbox" checked disabled> ${t.access}</label>` : `<label><input name="scope" type="checkbox" value="${escape(x)}"${selected.includes(x) ? " checked" : ""}> ${t.offline}</label>`).join("")}
</fieldset>
<div class="actions">
<button name="decision" value="approve" type="submit">${t.connect}</button>
<button name="decision" value="deny" type="submit" formnovalidate>${t.cancel}</button>
</div>
</form>
</main>
</body>
</html>`;
}

function consentPage(info, handle, lang, headers, options = {}, status = 200) {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-frame-options", "DENY");
  headers.set("x-content-type-options", "nosniff");
  // Omit form-action so Chromium allows post-approval 302 redirects to dynamically registered OAuth client callback origins.
  headers.set("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  return new Response(consentHtml(info,handle,lang,options), {headers,status});
}

export const consentHandler = {
  async fetch(req, env) {
    const url = new URL(req.url);
    const oauth = env.OAUTH_PROVIDER;
    const lang = consentLanguage(req);
    if (url.pathname === "/health") return Response.json({status:"ok",version:pkg.version},{headers:{"cache-control":"no-store"}});
    if (url.pathname === "/authorize" && req.method === "GET") {
      const authReq = await oauth.parseAuthRequest(req);
      const info = await oauth.describeConsent(authReq);
      const {handle, headers} = await oauth.beginConsent(authReq);
      return consentPage(info,handle,lang,headers);
    }
    if (url.pathname === "/authorize" && req.method === "POST") {
      const form = await req.formData();
      const handle = String(form.get("handle") ?? "");
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(req,handle);
        return new Response(null,{status:302,headers:denied.headers});
      }
      const { success } = await env.AUTH_RATE_LIMIT.limit({ key: "authorize" });
      if (!success) return new Response(messages[lang].limited + " " + messages[lang].restart, {status:429,headers:{"cache-control":"no-store","retry-after":"60"}});
      const selected = form.getAll("scope").map(String).filter(x => x === "mcp:access" || x === "offline_access");
      const error = !await verifyAccessSecret(form.get("access_secret"), env.MCP_ACCESS_SECRET) ? "invalid" : !selected.includes("mcp:access") ? "required" : null;
      if (error) {
        // 同意ハンドルを検証・消費してから、同じ認可要求の新しいハンドルを発行する。
        const previous = await oauth.approveConsent(req,handle);
        const info = await oauth.describeConsent(previous.request);
        const next = await oauth.beginConsent(previous.request);
        return consentPage(info,next.handle,lang,next.headers,{error,selected},400);
      }
      const approved = await oauth.approveConsent(req,handle,{scope:selected});
      const {redirectTo} = await oauth.completeAuthorization({
        request:approved.request,userId:"owner",scope:approved.request.scope,
        metadata:{label:"owner"},props:{authVersion:await authVersion(env)}
      });
      approved.headers.set("Location",redirectTo);
      return new Response(null,{status:302,headers:approved.headers});
    }
    return new Response(messages[lang].notFound, { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
};
