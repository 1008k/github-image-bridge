import { ImageBridgeError } from "./errors.mjs";
import { detectFormat, formats } from "./formats.mjs";
export const MAX_BYTES = 5_000_000;
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
function safeFileUrl(value) {
  let u;
  try { u = new URL(value); } catch { throw new ImageBridgeError("Invalid file URL"); }
  if (u.protocol !== "https:" || u.username || u.password || u.port)
    throw new ImageBridgeError("File URL must use HTTPS without credentials or a non-default port");
  const host = u.hostname.toLowerCase().replace(/\.+$/, "");
  if (host === "localhost" || host.endsWith(".localhost") ||
      host === "local" || host === "internal" || host === "home.arpa" || host.endsWith(".home.arpa") ||
      host.endsWith(".local") || host.endsWith(".internal") ||
      host.startsWith("[") || /^\d+\.\d+\.\d+\.\d+$/.test(host))
    throw new ImageBridgeError("Local or internal file addresses are not allowed");
  return u;
}
export async function readLimitedBytes(res, maxBytes = MAX_BYTES, signal, operation = "Image body read failed") {
  const length = res.headers.get("content-length");
  if (length !== null && Number(length) > maxBytes) throw new ImageBridgeError("File exceeds the size limit", "SIZE_LIMIT");
  if (!res.body) throw new ImageBridgeError("File body is empty");
  const parts = []; let size = 0;
  const reader = res.body.getReader();
  const abort = () => { void reader.cancel(signal.reason).catch(() => {}); };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    signal?.throwIfAborted();
    while (true) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new ImageBridgeError("File exceeds the size limit", "SIZE_LIMIT");
      parts.push(value);
    }
  } catch (error) {
    if (error instanceof ImageBridgeError) throw error;
    throw new ImageBridgeError(operation, signal?.aborted ? "BODY_READ_TIMEOUT" : "BODY_READ_FAILED");
  } finally {
    signal?.removeEventListener("abort", abort);
    // A stalled underlying source must not delay the abort response.
    void reader.cancel().catch(() => {});
  }
  const data = new Uint8Array(size); let offset = 0;
  for (const part of parts) { data.set(part, offset); offset += part.byteLength; }
  return data;
}

export async function readImage(value, { fetchImpl = fetch, maxBytes = MAX_BYTES } = {}) {
  if (typeof value !== "string" || !value.trim()) throw new ImageBridgeError("Missing image URL");
  const url = safeFileUrl(value);
  let res;
  const signal = AbortSignal.timeout(15_000);
  try {
    res = await fetchImpl(url.toString(), { redirect: "manual", signal });
  } catch {
    throw new ImageBridgeError("Image download failed", signal.aborted ? "DOWNLOAD_TIMEOUT" : "DOWNLOAD_FAILED");
  }
  if (res.status >= 300 && res.status < 400) throw new ImageBridgeError(`File download redirect refused: HTTP ${res.status}`, "REDIRECT_REFUSED", { http_status: res.status });
  if (!res.ok) throw new ImageBridgeError(`File download failed: HTTP ${res.status}`, "DOWNLOAD_HTTP_ERROR", { http_status: res.status });
  return readImageBody(res, { maxBytes, signal, operation: "Image download body read failed" });
}

export async function readImageBody(res, { maxBytes = MAX_BYTES, signal, operation } = {}) {
  const data = await readLimitedBytes(res, maxBytes, signal, operation);
  const size = data.length;
  const format = detectFormat(data);
  if (!format) throw new ImageBridgeError("Unsupported image format", "UNSUPPORTED_FORMAT");
  const hash = await crypto.subtle.digest("SHA-256", data);
  return { bytes: data, size_bytes: size, format, mime_type: formats[format], sha256: hex(new Uint8Array(hash)), signature_valid: true };
}

export async function inspectImage(url, options) {
  const { bytes, ...result } = await readImage(url, options);
  return result;
}
