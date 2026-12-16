// Optional inspection must not turn a successful transfer into a failure.
// Images.info is a free operation; do not decode pixels or transform the image.
export async function imageDimensions(image, env, timeoutMs = 3000) {
  if (typeof env.IMAGES?.info !== "function") return {};
  let timer;
  try {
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
