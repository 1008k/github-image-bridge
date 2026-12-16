// Only explicitly authored operation errors are safe to return to MCP clients.
export class ImageBridgeError extends Error {
  constructor(message, code = "IMAGE_OPERATION_FAILED", { current_blob_sha, http_status, timed_out } = {}) {
    super(message);
    this.code = code;
    if (timed_out === true) this.timed_out = true;
    if (/^[a-f0-9]{40}$/.test(current_blob_sha ?? "")) this.current_blob_sha = current_blob_sha;
    if (Number.isInteger(http_status) && http_status >= 100 && http_status <= 599) this.http_status = http_status;
  }
}

export function publicErrorDetails(error) {
  return {
    code: error instanceof ImageBridgeError ? error.code : "IMAGE_OPERATION_FAILED",
    ...(error instanceof ImageBridgeError && error.current_blob_sha ? { current_blob_sha: error.current_blob_sha } : {}),
    ...(error instanceof ImageBridgeError && error.http_status !== undefined ? { http_status: error.http_status } : {})
  };
}

// Keep human-readable text and existing error behavior; avoid success-schema validation of errors.
export function publicToolError(error) {
  const details = publicErrorDetails(error);
  return {
    isError: true,
    content: [{ type: "text", text: publicErrorMessage(error) + "\n" + JSON.stringify(details) }]
  };
}

export function publicErrorMessage(error) {
  return error instanceof ImageBridgeError ? error.message : "Image operation failed";
}

// Do not expose upstream exception messages, which may contain credentials or signed URLs.
export async function fetchForOperation(fetchImpl, url, options, operation, code = "NETWORK_FAILED") {
  try {
    return await fetchImpl(url, options);
  } catch {
    throw new ImageBridgeError(`${operation}: network request failed or timed out`, options.signal?.aborted ? "NETWORK_TIMEOUT" : code);
  }
}
