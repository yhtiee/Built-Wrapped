// Public values only. The service role key never reaches the web app: privileged work runs in Edge Functions.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const functionsUrl = (name: string) => `${SUPABASE_URL}/functions/v1/${name}`;
