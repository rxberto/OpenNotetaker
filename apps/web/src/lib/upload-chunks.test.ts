import { describe, expect, it } from "vitest";
import {
  CHUNK_BYTES,
  chunkCount,
  chunkRange,
  expectedChunkBytes,
  UPLOAD_ID_RE,
} from "./upload-chunks";

describe("chunked upload helpers", () => {
  it("splits a file into 8 MiB pieces with a shorter last one", () => {
    const size = CHUNK_BYTES * 2 + 1234;
    expect(chunkCount(size)).toBe(3);
    expect(expectedChunkBytes(size, 0)).toBe(CHUNK_BYTES);
    expect(expectedChunkBytes(size, 2)).toBe(1234);
    expect(chunkRange(size, 2)).toEqual([CHUNK_BYTES * 2, size]);
  });

  it("handles a file that fits in one piece and an exact multiple", () => {
    expect(chunkCount(10)).toBe(1);
    expect(expectedChunkBytes(10, 0)).toBe(10);
    expect(chunkCount(CHUNK_BYTES * 2)).toBe(2);
    expect(expectedChunkBytes(CHUNK_BYTES * 2, 1)).toBe(CHUNK_BYTES);
  });

  it("rejects out-of-range or malformed indexes", () => {
    expect(expectedChunkBytes(10, 1)).toBeNull();
    expect(expectedChunkBytes(10, -1)).toBeNull();
    expect(expectedChunkBytes(10, 0.5)).toBeNull();
    expect(chunkCount(0)).toBe(0);
  });

  it("only accepts UUID upload ids (no path tricks)", () => {
    expect(UPLOAD_ID_RE.test("3f2b8c1e-9a4d-4c7e-8b1a-2d3e4f5a6b7c")).toBe(true);
    expect(UPLOAD_ID_RE.test("../../etc/passwd")).toBe(false);
    expect(UPLOAD_ID_RE.test("3F2B8C1E-9A4D-4C7E-8B1A-2D3E4F5A6B7C")).toBe(false);
  });
});
