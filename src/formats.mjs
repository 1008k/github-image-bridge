export const formats = {
  png: "image/png", webp: "image/webp", jpeg: "image/jpeg", gif: "image/gif",
  avif: "image/avif", apng: "image/apng", ico: "image/vnd.microsoft.icon", icns: "image/icns", svg: "image/svg+xml"
};
export const extensions = new Map(Object.keys(formats).map(format => [format, format]));
extensions.set("jpg", "jpeg");

export function detectFormat(data) {
  const size = data.length;
  const ascii = (start, end) => String.fromCharCode(...data.subarray(start, end));
  const view = new DataView(data.buffer, data.byteOffset, size);
  if (size >= 8 && data[0] === 137 && ascii(1, 4) === "PNG" &&
      data[4] === 13 && data[5] === 10 && data[6] === 26 && data[7] === 10) {
    for (let offset = 8; offset + 12 <= size;) {
      const length = view.getUint32(offset);
      if (length > size - offset - 12) break;
      const type = ascii(offset + 4, offset + 8);
      if (type === "acTL" && length === 8 && view.getUint32(offset + 8) > 0) return "apng";
      if (type === "IDAT" || type === "IEND") break;
      offset += length + 12;
    }
    return "png";
  }
  if (size >= 16 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (size >= 3 && data[0] === 255 && data[1] === 216 && data[2] === 255) return "jpeg";
  if (size >= 13 && ["GIF87a", "GIF89a"].includes(ascii(0, 6))) return "gif";
  if (size >= 22 && view.getUint32(0, true) === 0x00010000 &&
      view.getUint16(4, true) > 0 && 6 + 16 * view.getUint16(4, true) <= size) return "ico";
  if (size >= 8 && ascii(0, 4) === "icns" && view.getUint32(4) === size) return "icns";
  if (size >= 16 && ascii(4, 8) === "ftyp") {
    const length = view.getUint32(0);
    if (length >= 16 && length <= size && length % 4 === 0) {
      const isAvif = offset => ["avif", "avis"].includes(ascii(offset, offset + 4));
      if (isAvif(8)) return "avif";
      for (let offset = 16; offset < length; offset += 4) {
        if (isAvif(offset)) return "avif";
      }
    }
  }
  return detectSvg(data);
}

function detectSvg(data) {
  // Identify SVG by its root opening tag, not by validating the entire XML document.
  // Limit inspection to 8 KiB; unusually long XML prologs are unsupported.
  const prefix = new TextDecoder().decode(data.subarray(0, 8192));
  let rest = prefix.trimStart();
  if (rest.startsWith("<?xml")) {
    const end = rest.indexOf("?>");
    if (end === -1) return null;
    rest = rest.slice(end + 2).trimStart();
  }
  while (rest.startsWith("<!--")) {
    const end = rest.indexOf("-->");
    if (end === -1) return null;
    rest = rest.slice(end + 3).trimStart();
  }
  const root = rest.match(/^<svg(?=[\s/>])((?:"[^"]*"|'[^']*'|[^"'<>])*)>/);
  if (root) {
    const attributes = root[1].matchAll(/\s+([^\s=/"'<>]+)\s*=\s*("[^"]*"|'[^']*')/g);
    for (const [, name, value] of attributes) {
      if (name === "xmlns" && value.slice(1, -1) === "http://www.w3.org/2000/svg") return "svg";
    }
  }
  return null;
}
