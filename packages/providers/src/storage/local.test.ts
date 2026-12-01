import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { describe, expect, it } from "vitest";
import { LocalStorageProvider } from "./local";

describe("LocalStorageProvider", () => {
  const storage = new LocalStorageProvider(mkdtempSync(path.join(tmpdir(), "ont-storage-")));

  it("writes, reads, sizes and deletes files", async () => {
    await storage.put("u1/rec/original.mp3", Readable.from(["hola"]), "audio/mpeg");
    expect(await text(await storage.get("u1/rec/original.mp3"))).toBe("hola");
    expect(await storage.size("u1/rec/original.mp3")).toBe(4);
    await storage.delete("u1/rec/original.mp3");
    await expect(storage.size("u1/rec/original.mp3")).rejects.toThrow();
  });

  it("deleting a recording's folder removes its audio and photos", async () => {
    await storage.put("u1/rec2/original.mp3", Readable.from(["a"]), "audio/mpeg");
    await storage.put("u1/rec2/photos/p.jpg", Readable.from(["b"]), "image/jpeg");
    await storage.delete("u1/rec2");
    await expect(storage.size("u1/rec2/original.mp3")).rejects.toThrow();
    await expect(storage.size("u1/rec2/photos/p.jpg")).rejects.toThrow();
  });

  it("rejects refs that escape the root", () => {
    expect(() => storage.resolve("../etc/passwd")).toThrow(/escapes/);
  });
});
