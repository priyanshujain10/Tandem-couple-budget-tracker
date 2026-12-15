import { createDemoBackend } from "./demo";
import { createSupabaseBackend } from "./supabase";
import type { Backend } from "./types";

export type BackendBoot = { backend: Backend; error?: undefined } | { backend?: undefined; error: string };

let instance: Backend | null = null;

/**
 * Demo mode is only allowed outside production, or when NEXT_PUBLIC_DEMO_MODE=1 is set explicitly.
 * A production build with missing/misnamed Supabase variables fails loudly instead of showing fake data.
 */
export function bootBackend(): BackendBoot {
  if (instance) return { backend: instance };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const demoAllowed = process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DEMO_MODE === "1";

  if (url && key) {
    try {
      instance = createSupabaseBackend(url, key);
    } catch {
      return { error: "NEXT_PUBLIC_SUPABASE_URL is not a valid URL." };
    }
  } else if (url || key) {
    return { error: "Only one of NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY is set. Both are required." };
  } else if (demoAllowed) {
    instance = createDemoBackend();
  } else {
    return { error: "Missing NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY." };
  }
  return { backend: instance };
}
