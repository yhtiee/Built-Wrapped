"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function deleteMyData() {
  const supabase = await createClient();
  const { error } = await supabase.rpc("gw_delete_my_data");
  if (error) {
    console.error(`[account] delete failed: ${error.message}`);
    redirect(`/?error=${encodeURIComponent("Couldn't delete your data. Please try again.")}`);
  }
  await supabase.auth.signOut();
  console.log("[account] user data deleted");
  redirect("/?deleted=1");
}
