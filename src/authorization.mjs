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
