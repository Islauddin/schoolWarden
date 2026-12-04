import { createClient } from "@supabase/supabase-js";

// Reads go straight to Supabase; Row Level Security decides what each user sees.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);

/** Throw the PostgREST error so screens can show it; return the rows otherwise. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}
