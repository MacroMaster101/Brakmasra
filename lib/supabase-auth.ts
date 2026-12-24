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

/**
 * `emailedCode` is for requests answered by a typed 6-digit code. They need no link secret
 * ("code verifier"), and saving one would make Next.js refresh the page behind the code step.
 * In a tab opened before a new release that refresh is a full reload, which empties the form.
 */
export async function createAuthClient({ emailedCode = false }: { emailedCode?: boolean } = {}) {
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
            if (emailedCode && name.endsWith("-code-verifier")) return;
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
