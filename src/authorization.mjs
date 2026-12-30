// パスワードマネージャーの生成形式を許容し、空白・制御文字と極端な長さを拒否する。
export function validAccessSecret(secret) {
  return typeof secret === "string" && secret.length >= 32 && secret.length <= 256 && !/[^!-~]/.test(secret);
}

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

export async function verifyAccessSecret(input, secret) {
  if (!validAccessSecret(secret) || !validAccessSecret(input)) return false;
  const a = await digest(input);
  const b = await digest(secret);
  // 固定長のダイジェストを比較し、入力の一致位置で処理を打ち切らない。
  if (typeof crypto.subtle.timingSafeEqual === "function") return crypto.subtle.timingSafeEqual(a, b);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function authVersion(env) {
  if (!validAccessSecret(env.MCP_ACCESS_SECRET)) return null;
  return Array.from(await digest("image-bridge-auth-v2:" + env.MCP_ACCESS_SECRET), b => b.toString(16).padStart(2, "0")).join("");
}

export async function canAccessMcp(ctx, env = {}) {
  const version = await authVersion(env);
  return Boolean(version && ctx.props?.authVersion === version && ctx.auth?.scope?.includes("mcp:access") === true);
}

export function serverOrigin(env) {
  try {
    const url = new URL(env.MCP_BASE_URL);
    if (url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash) return url.origin;
  } catch {}
  return null;
}

const apiTokenPattern = /^gib_[a-f0-9]{64}$/;

// null means this request belongs to the existing OAuth flow.
export async function authorizeApiToken(req, env) {
  if (new URL(req.url).pathname !== "/mcp") return null;
  const token = /^Bearer (gib_.*)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return null;
  if (apiTokenPattern.test(env.MCP_API_TOKEN ?? "") && apiTokenPattern.test(token) &&
      await verifyAccessSecret(token, env.MCP_API_TOKEN)) return true;
  const { success } = await env.AUTH_RATE_LIMIT.limit({ key: "api-token" });
  return new Response("Invalid API token", { status: success ? 401 : 429, headers: {
    "cache-control": "no-store",
    ...(success ? { "WWW-Authenticate": 'Bearer error="invalid_token"' } : { "retry-after": "60" })
  } });
}

export function validateServerRequest(req, env) {
  const base = serverOrigin(env);
  if (!base || !validAccessSecret(env.MCP_ACCESS_SECRET) || !(env.GITHUB_ALLOWED_OWNERS ?? "").split(",").some(owner => owner.trim()) || !/^github_pat_[^\s]+$/.test(env.GITHUB_TOKEN ?? "") || !env.AUTH_RATE_LIMIT || !env.OAUTH_KV) {
    return { response: new Response("Server configuration is incomplete", { status: 503, headers: { "cache-control": "no-store" } }) };
  }
  if (new URL(req.url).origin !== base) {
    return { response: new Response("Invalid server URL", { status: 400, headers: { "cache-control": "no-store" } }) };
  }
  return { base };
}
