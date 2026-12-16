// Only explicitly authored operation errors are safe to return to MCP clients.
export class ImageBridgeError extends Error {}

export function publicErrorMessage(error) {
  return error instanceof ImageBridgeError ? error.message : "Image operation failed";
}

// Do not expose upstream exception messages, which may contain credentials or signed URLs.
export async function fetchForOperation(fetchImpl, url, options, operation) {
  try {
    return await fetchImpl(url, options);
  } catch {
    throw new ImageBridgeError(`${operation}: network request failed or timed out`);
  }
}
