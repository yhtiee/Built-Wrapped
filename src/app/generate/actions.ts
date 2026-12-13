"use server";

// Wrap status and start, run on the server with the user's session cookie (anon key + RLS-checked RPCs).
import { createClient } from "@/lib/supabase/server";
import type { MyWrap } from "@/lib/wrap";

export type WrapResponse = { wrap: MyWrap | null; error: string | null };

export async function getMyWrap(year: number): Promise<WrapResponse> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("gw_my_wrap", { p_year: year });
  if (error) console.error(`[generate] gw_my_wrap failed: ${error.message}`);
  return { wrap: (data as MyWrap | null) ?? null, error: error?.message ?? null };
}

export async function startWrap(year: number, force = false): Promise<WrapResponse> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("gw_enqueue_wrap", { p_year: year, p_force: force });
  if (error) {
    console.error(`[generate] gw_enqueue_wrap failed: ${error.message}`);
    return { wrap: (await getMyWrap(year)).wrap, error: error.message };
  }
  console.log(`[generate] wrap ${year} queued${force ? " (restart)" : ""}`);
  return getMyWrap(year);
}
