import type { FileChange, WorkUnit } from "../supabase/functions/_shared/types.ts";

export function file(path: string, additions: number, deletions = 0, patch?: string): FileChange {
  return { path, status: "modified", additions, deletions, patch };
}

export function unit(overrides: Partial<WorkUnit> = {}): WorkUnit {
  return {
    id: "pr:me/app#1",
    repo: "me/app",
    type: "pr",
    title: "Add team invitations",
    body: "",
    url: "https://github.com/me/app/pull/1",
    authorLogin: "me",
    createdAt: "2026-03-01T10:00:00Z",
    mergedAt: "2026-03-03T10:00:00Z",
    state: "MERGED",
    commitMessages: [],
    commitShas: [],
    files: [file("src/invites/api.ts", 120, 4), file("src/invites/page.tsx", 90, 0)],
    additions: 210,
    deletions: 4,
    ...overrides,
  };
}
