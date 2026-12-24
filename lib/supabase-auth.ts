import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getAuthEnvironment } from "@/lib/auth";

/** Removes this browser's sign-in, every cookie part of it, without asking Supabase. */
export async function clearAuthCookies() {
  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (name.startsWith("sb-") && name.includes("-auth-token")) cookieStore.delete(name);
  }
}

export async function createAuthClient() {
  const cookieStore = await cookies();
  const { publishableKey, url } = getAuthEnvironment();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, options, value }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies. The root proxy refreshes
          // the session before rendering and applies any cookie changes.
        }
      },
    },
  });
}
