"use client";

// Shared "published" state, so the owner bar and the reel's last slide stay in step.
import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

let published: boolean | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function usePublished(initial: boolean): [boolean, (next: boolean, year: number) => Promise<boolean>] {
  const value = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => published ?? initial,
    () => initial,
  );
  const set = async (next: boolean, year: number) => {
    const { data, error } = await createClient().rpc("gw_set_published", { p_year: year, p_published: next });
    if (error || !data) return false;
    published = next;
    emit();
    return true;
  };
  return [value, set];
}
