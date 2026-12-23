// Optional inspection must not turn a successful transfer into a failure.
// The deadline bounds response latency, not the underlying binding call, which has no abort option.
export async function imageDimensions(image, env, timeoutMs = 3000) {
  if (image.format === "svg") return {};
  let timer;
  try {
    if (typeof env.IMAGES?.info !== "function") return {};
    const info = await Promise.race([
      env.IMAGES.info(new Blob([image.bytes]).stream()),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); })
    ]);
    if (Number.isSafeInteger(info?.width) && info.width > 0 &&
        Number.isSafeInteger(info?.height) && info.height > 0) {
      return { width: info.width, height: info.height };
    }
  } catch {
    // Unsupported formats and unavailable bindings do not prevent ordinary transfers.
  } finally {
    clearTimeout(timer);
  }
  return {};
}
