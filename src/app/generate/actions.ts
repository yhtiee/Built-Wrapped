"use server";

// Wrap status and start, run on the server with the anon key (public gw_* RPCs; there is no sign-in).
import { createClient } from "@/lib/supabase/client";
import type { WrapState } from "@/lib/wrap";

export type WrapResponse = { wrap: WrapState | null; error: string | null };

export async function getWrapStatus(login: string, year: number): Promise<WrapResponse> {
  const { data, error } = await createClient().rpc("gw_wrap_status", { p_login: login, p_year: year });
  if (error) console.error(`[generate] gw_wrap_status failed: ${error.message}`);
  return { wrap: (data as WrapState | null) ?? null, error: error?.message ?? null };
}

export async function startWrap(login: string, year: number, force = false): Promise<WrapResponse> {
  const { error } = await createClient().rpc("gw_enqueue_wrap", { p_login: login, p_year: year, p_force: force });
  if (error) {
    console.error(`[generate] gw_enqueue_wrap failed: ${error.message}`);
    return { wrap: (await getWrapStatus(login, year)).wrap, error: error.message };
  }
  console.log(`[generate] wrap ${login}/${year} queued${force ? " (restart)" : ""}`);
  return getWrapStatus(login, year);
}
