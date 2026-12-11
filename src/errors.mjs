// Only explicitly authored operation errors are safe to return to MCP clients.
export class ImageBridgeError extends Error {}

export function publicErrorMessage(error) {
  return error instanceof ImageBridgeError ? error.message : "Image operation failed";
}
