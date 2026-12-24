import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("sign-in pages", () => {
  // /account asks Supabase who is signed in. If these pages trusted the cookie
  // alone, a deleted or signed-out account would bounce between them forever.
  it.each(["app/login/page.tsx", "app/signup/page.tsx"])("%s asks Supabase before sending anyone on", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).toMatch(/if \((!signOutFailed && )?await getCurrentMember\(\)\) redirect\(/);
    expect(source).not.toContain("getClaims");
  });
});
