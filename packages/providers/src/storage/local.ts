import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { StorageProvider } from "../types";

/**
 * Stores files under a root directory (a Docker volume shared by web and worker).
 * Refs are relative POSIX paths; anything escaping the root is rejected.
 */
export class LocalStorageProvider implements StorageProvider {
  readonly id = "local" as const;

  constructor(private readonly root: string) {}

  resolve(ref: string): string {
    const full = path.resolve(this.root, ref);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) {
      throw new Error("Storage ref escapes the storage root");
    }
    return full;
  }

  async put(ref: string, data: Readable, _mime: string) {
    const full = this.resolve(ref);
    await mkdir(path.dirname(full), { recursive: true });
    await pipeline(data, createWriteStream(full));
    return { ref };
  }

  async get(ref: string) {
    return createReadStream(this.resolve(ref));
  }

  async size(ref: string) {
    return (await stat(this.resolve(ref))).size;
  }

  /** Local files are served by the authenticated /api/audio/:id route, never directly. */
  async getPlaybackUrl(ref: string) {
    return this.resolve(ref);
  }

  /**
   * Deletes a file or a whole folder (a recording's folder holds its audio and photos). Before,
   * a folder failed silently (rm without `recursive`), so deleted recordings left their audio.
   */
  async delete(ref: string) {
    await rm(this.resolve(ref), { force: true, recursive: true });
  }
}
