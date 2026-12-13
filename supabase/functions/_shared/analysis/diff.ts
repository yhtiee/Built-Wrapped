// Unified-diff helpers: split a patch into added/removed lines and trim it for LLM input.

export interface PatchLines {
  added: string[];
  removed: string[];
}

export function parsePatch(patch: string | undefined): PatchLines {
  const added: string[] = [];
  const removed: string[] = [];
  if (!patch) return { added, removed };
  for (const line of patch.split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) added.push(line.slice(1));
    else if (line.startsWith("-")) removed.push(line.slice(1));
  }
  return { added, removed };
}

/**
 * Keep hunk headers and the first `maxChangedLines` changed lines of a patch.
 * Context lines are dropped: we want the substance, not the surroundings.
 */
export function trimPatch(patch: string | undefined, maxChangedLines = 40): string {
  if (!patch) return "";
  const out: string[] = [];
  let changed = 0;
  let skipped = 0;
  for (const line of patch.split("\n")) {
    if (line.startsWith("@@")) {
      out.push(line.replace(/^(@@[^@]*@@).*$/, "$1"));
      continue;
    }
    if (line.startsWith("+") || line.startsWith("-")) {
      if (line.trim().length <= 1) continue; // blank added/removed line
      if (changed < maxChangedLines) {
        out.push(line.length > 200 ? line.slice(0, 200) + "…" : line);
        changed++;
      } else skipped++;
    }
  }
  if (skipped) out.push(`… (${skipped} more changed lines)`);
  return out.join("\n");
}
