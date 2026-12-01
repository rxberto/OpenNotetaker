import { describe, expect, it } from "vitest";
import { sanitizeImage, sniffImage } from "./image-safe";

const seg = (marker: number, body: number[]) => [
  0xff,
  marker,
  (body.length + 2) >> 8,
  (body.length + 2) & 0xff,
  ...body,
];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** A tiny JPEG-shaped buffer: SOI, APP0, APP1 (EXIF with orientation 6 + "GPS"), COM, SOS, EOI. */
function jpeg() {
  const tiff = [
    0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0,
  ];
  return new Uint8Array([
    0xff,
    0xd8,
    ...seg(0xe0, ascii("JFIF\0")),
    ...seg(0xe1, [...ascii("Exif\0\0"), ...tiff, ...ascii("GPS 40.4N")]),
    ...seg(0xfe, ascii("secret comment")),
    0xff,
    0xda,
    0,
    2,
    1,
    2,
    3,
    0xff,
    0xd9,
  ]);
}

describe("sanitizeImage", () => {
  it("knows the type from the bytes", () => {
    expect(sniffImage(jpeg())).toBe("image/jpeg");
    expect(sniffImage(new Uint8Array(ascii("<svg onload=alert(1)>")))).toBeNull();
  });

  it("removes EXIF (GPS…) and comments from a JPEG but keeps the orientation", () => {
    const r = sanitizeImage(jpeg());
    expect(r?.mime).toBe("image/jpeg");
    expect(r?.orientation).toBe(6);
    const text = String.fromCharCode(...(r?.data ?? []));
    expect(text).not.toContain("GPS");
    expect(text).not.toContain("secret");
    expect(text).toContain("JFIF");
    expect(r?.data.at(-1)).toBe(0xd9);
  });

  it("drops anything after the end of the image (Motion Photo video) and non-colour APP2", () => {
    const base = jpeg();
    const withTail = new Uint8Array([
      ...base.subarray(0, 2),
      ...seg(0xe2, ascii("MPF\0secret-exif")),
      ...seg(0xe2, ascii("ICC_PROFILE\0abc")),
      ...base.subarray(2),
      ...ascii("ftypmp42 GPS video"),
    ]);
    const text = String.fromCharCode(...(sanitizeImage(withTail)?.data ?? []));
    expect(text).toContain("ICC_PROFILE");
    expect(text).not.toContain("MPF");
    expect(text).not.toContain("ftyp");
    expect(text.endsWith("\xff\xd9")).toBe(true);
  });

  it("keeps only drawing chunks of a PNG", () => {
    const chunk = (type: string, body: number[]) => [
      0,
      0,
      0,
      body.length,
      ...ascii(type),
      ...body,
      0,
      0,
      0,
      0,
    ];
    const png = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x0d,
      0x0a,
      0x1a,
      0x0a,
      ...chunk("IHDR", Array(13).fill(0)),
      ...chunk("tEXt", ascii("Author\0me")),
      ...chunk("IDAT", [1, 2, 3]),
      ...chunk("IEND", []),
    ]);
    const text = String.fromCharCode(...(sanitizeImage(png)?.data ?? []));
    expect(text).toContain("IHDR");
    expect(text).toContain("IEND");
    expect(text).not.toContain("tEXt");
  });

  it("rejects broken files", () => {
    expect(sanitizeImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]))).toBeNull();
  });
});
