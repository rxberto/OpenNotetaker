/**
 * Photos uploaded to a recording: the real type comes from the bytes (never the name or the
 * client's MIME), and every metadata block is removed before storing (EXIF has GPS position,
 * phone model, dates; PNG text chunks can carry anything). Only JPEG and PNG are accepted
 * (iPhone and Android convert camera photos to JPEG on upload). Pure, unit-tested.
 */
export type ImageMime = "image/jpeg" | "image/png";

export function sniffImage(buf: Uint8Array): ImageMime | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length > 8 && png.every((b, i) => buf[i] === b)) return "image/png";
  return null;
}

/** EXIF orientation (1–8) from a JPEG's APP1 block, or 1. Read before the block is removed. */
function exifOrientation(seg: Uint8Array): number {
  // seg = "Exif\0\0" + TIFF header + IFD0
  if (String.fromCharCode(...seg.subarray(0, 4)) !== "Exif") return 1;
  const tiff = seg.subarray(6);
  const le = tiff[0] === 0x49;
  const u16 = (o: number) =>
    le ? (tiff[o] ?? 0) | ((tiff[o + 1] ?? 0) << 8) : ((tiff[o] ?? 0) << 8) | (tiff[o + 1] ?? 0);
  const u32 = (o: number) => (le ? u16(o) | (u16(o + 2) << 16) : (u16(o) << 16) | u16(o + 2));
  const ifd = u32(4);
  const entries = u16(ifd);
  for (let i = 0; i < entries; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > tiff.length) break;
    if (u16(e) === 0x0112) {
      const v = u16(e + 8);
      return v >= 1 && v <= 8 ? v : 1;
    }
  }
  return 1;
}

/** JPEG without APP1–APP15 (EXIF, XMP, maker notes…) and comments; keeps JFIF and ICC colour. */
function stripJpeg(buf: Uint8Array): { data: Uint8Array; orientation: number } | null {
  const out: Uint8Array[] = [buf.subarray(0, 2)];
  let orientation = 1;
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1] ?? 0;
    if (marker === 0xda) {
      // Image data until the first end-of-image marker; anything after it (a "Motion Photo"
      // video, extra images with their own EXIF) is dropped.
      let eoi = buf.length;
      for (let j = i + 2; j + 1 < buf.length; j++) {
        if (buf[j] === 0xff && buf[j + 1] === 0xd9) {
          eoi = j + 2;
          break;
        }
      }
      out.push(buf.subarray(i, eoi));
      break;
    }
    const len = ((buf[i + 2] ?? 0) << 8) | (buf[i + 3] ?? 0);
    if (len < 2 || i + 2 + len > buf.length) return null;
    const seg = buf.subarray(i, i + 2 + len);
    if (marker === 0xe1) orientation = exifOrientation(seg.subarray(4)) || orientation;
    // APP2 only when it's the colour profile (MPF/FlashPix also use APP2 and carry metadata).
    const icc = marker === 0xe2 && String.fromCharCode(...seg.subarray(4, 15)) === "ICC_PROFILE";
    const metadata = (marker >= 0xe1 && marker <= 0xef && !icc) || marker === 0xfe;
    if (!metadata) out.push(seg);
    i += 2 + len;
  }
  const size = out.reduce((n, p) => n + p.length, 0);
  const data = new Uint8Array(size);
  let o = 0;
  for (const p of out) {
    data.set(p, o);
    o += p.length;
  }
  return { data, orientation };
}

const PNG_KEEP = new Set([
  "IHDR",
  "PLTE",
  "IDAT",
  "IEND",
  "tRNS",
  "gAMA",
  "cHRM",
  "sRGB",
  "iCCP",
  "sBIT",
  "pHYs",
]);

/** PNG with only the chunks needed to draw it (no text, EXIF or timestamps). */
function stripPng(buf: Uint8Array): Uint8Array | null {
  const out: Uint8Array[] = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len =
      (((buf[i] ?? 0) << 24) >>> 0) +
      ((buf[i + 1] ?? 0) << 16) +
      ((buf[i + 2] ?? 0) << 8) +
      (buf[i + 3] ?? 0);
    const type = String.fromCharCode(...buf.subarray(i + 4, i + 8));
    const end = i + 12 + len;
    if (end > buf.length) return null;
    if (PNG_KEEP.has(type)) out.push(buf.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  const size = out.reduce((n, p) => n + p.length, 0);
  const data = new Uint8Array(size);
  let o = 0;
  for (const p of out) {
    data.set(p, o);
    o += p.length;
  }
  return data;
}

/** The cleaned image, or null when it isn't a well-formed JPEG/PNG. */
export function sanitizeImage(
  buf: Uint8Array,
): { data: Uint8Array; mime: ImageMime; orientation: number } | null {
  const mime = sniffImage(buf);
  if (mime === "image/jpeg") {
    const r = stripJpeg(buf);
    return r ? { ...r, mime } : null;
  }
  if (mime === "image/png") {
    const data = stripPng(buf);
    return data ? { data, mime, orientation: 1 } : null;
  }
  return null;
}
