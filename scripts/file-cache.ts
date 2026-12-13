// File-backed KVCache for the CLI: one JSON file per key under .cache/.
// Doubles as GitHub fixtures, so re-runs while tuning are offline and free.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { KVCache } from "../supabase/functions/_shared/types.ts";

export class FileCache implements KVCache {
  constructor(private dir: string) {}

  private path(key: string): string {
    const safe = key.replace(/[^a-zA-Z0-9_-]/g, "_");
    const ns = safe.split("_")[0] || "misc";
    return join(this.dir, ns, safe + ".json");
  }

  async get<T>(key: string): Promise<T | undefined> {
    try {
      return JSON.parse(await readFile(this.path(key), "utf8")) as T;
    } catch {
      return undefined;
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    const p = this.path(key);
    await mkdir(join(p, ".."), { recursive: true });
    await writeFile(p, JSON.stringify(value));
  }
}
