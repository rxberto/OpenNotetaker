import "server-only";
import { loadBaseEnv } from "@opennotetaker/config";
import { LocalStorageProvider } from "@opennotetaker/providers";

let storage: LocalStorageProvider | undefined;

export function getStorage(): LocalStorageProvider {
  storage ??= new LocalStorageProvider(loadBaseEnv().STORAGE_DIR);
  return storage;
}
