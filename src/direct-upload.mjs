import { ImageBridgeError, publicErrorMessage, publicErrorDetails } from "./errors.mjs";
import { serverOrigin, validAccessSecret } from "./authorization.mjs";
import { readImageBody } from "./inspect.mjs";
import { uploadGithubImage, validateUpload } from "./upload.mjs";

export const UPLOAD_TTL = 300;
export const UPLOAD_PATH = "/upload";
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const MAX_TOKEN_LENGTH = 8192;

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
function decode(value) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
}
async function signingKey(env) {
  if (!serverOrigin(env) || !validAccessSecret(env.MCP_ACCESS_SECRET)) throw new ImageBridgeError("Upload authorization is not configured");
  // Separate this capability from OAuth and invalidate it when the PAT, connection key or origin changes.
  const material = encoder.encode(JSON.stringify(["image-bridge-upload-v1", serverOrigin(env), env.MCP_ACCESS_SECRET, env.GITHUB_TOKEN]));
  const key = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function prepareUpload(destination, env, now = Date.now()) {
  const { maxBytes } = validateUpload(destination, env);
  const payload = encode(encoder.encode(JSON.stringify({ destination, expires: Math.floor(now / 1000) + UPLOAD_TTL })));
  const signature = encode(new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(env), encoder.encode(payload))));
  const token = payload + "." + signature;
  if (token.length > MAX_TOKEN_LENGTH) throw new ImageBridgeError("Upload authorization is too large");
  // Keep the credential out of the URL, which may appear in access logs.
  return { upload_url: serverOrigin(env) + UPLOAD_PATH, upload_token: token, method: "PUT", expires_in: UPLOAD_TTL, max_bytes: maxBytes };
}

async function verifyUpload(token, env, now) {
  if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  try {
    const [payload, signature] = token.split(".");
    if (!await crypto.subtle.verify("HMAC", await signingKey(env), decode(signature), encoder.encode(payload))) return null;
    const { destination, expires } = JSON.parse(decoder.decode(decode(payload)));
    const current = Math.floor(now / 1000);
    if (!Number.isSafeInteger(expires) || expires <= current || expires > current + UPLOAD_TTL) return null;
    return { destination, expires };
  } catch {
    return null;
  }
}

function operationStatus(error) {
  if (!(error instanceof ImageBridgeError)) return 500;
  if (error.code === "SIZE_LIMIT") return 413;
  if (["FILE_EXISTS", "SHA_MISMATCH", "FILE_NOT_FOUND"].includes(error.code) || error.code === "GITHUB_WRITE_FAILED" && error.http_status === 409) return 409;
  if (error.code === "NETWORK_TIMEOUT") return 504;
  if (["GITHUB_WRITE_UNKNOWN", "GITHUB_TREE_FAILED", "GITHUB_BRANCH_FAILED", "GITHUB_DESTINATION_FAILED", "GITHUB_WRITE_FAILED", "TRANSFORM_FAILED"].includes(error.code)) {
    return error.timed_out || [408, 504].includes(error.http_status) ? 504 : 502;
  }
  return 400;
}

const reply = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { "cache-control": "no-store", ...headers } });

export async function handleDirectUpload(req, env, { now = Date.now, upload } = {}) {
  if (req.method !== "PUT") return reply({ error: "Method not allowed" }, 405, { allow: "PUT" });
  const authorization = req.headers.get("authorization") ?? "";
  const grant = await verifyUpload(authorization.startsWith("Bearer ") ? authorization.slice(7) : "", env, now());
  if (!grant) return reply({ error: "Invalid or expired upload authorization" }, 401);
  try {
    const { success } = await env.AUTH_RATE_LIMIT.limit({ key: "direct-upload" });
    if (!success) return reply({ error: "Upload rate limit exceeded" }, 429, { "retry-after": "60" });
    const result = await uploadGithubImage(grant.destination, env, {
      read: async (_, options) => {
        const remaining = grant.expires * 1000 - now();
        if (remaining <= 0) throw new ImageBridgeError("Upload authorization expired");
        const signal = AbortSignal.timeout(remaining);
        try {
          const image = await readImageBody(req, { ...options, signal });
          if (signal.aborted || now() >= grant.expires * 1000) throw new ImageBridgeError("Upload authorization expired");
          return image;
        } catch (error) {
          if (signal.aborted) throw new ImageBridgeError("Upload authorization expired");
          throw error;
        }
      },
      ...(upload ? { upload } : {})
    });
    return reply(result);
  } catch (error) {
    return reply({ error: publicErrorMessage(error), ...publicErrorDetails(error) }, operationStatus(error));
  }
}
