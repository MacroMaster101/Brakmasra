import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RESET_CODE_LENGTH } from "@/lib/reset-code";

const root = process.cwd();
const config = readFileSync(join(root, "supabase/config.toml"), "utf8");

// Variables Supabase documents for each template (Authentication > Emails).
// {{ .ConfirmationURL }} is deliberately excluded: its PKCE link only works in
// the browser that started the flow, so every link uses token_hash instead.
const authVariables = ["Token", "TokenHash", "SiteURL", "RedirectTo", "Email", "Data"];
const allowed: Record<string, string[]> = {
  confirmation: authVariables,
  invite: authVariables,
  magic_link: authVariables,
  email_change: [...authVariables, "NewEmail"],
  recovery: authVariables,
  reauthentication: ["Token", "SiteURL", "Email", "Data"],
  password_changed: ["Email", "Data", "SiteURL"],
  email_changed: ["Email", "OldEmail", "Data", "SiteURL"],
  phone_changed: ["Email", "Phone", "OldPhone", "Data", "SiteURL"],
  identity_linked: ["Email", "Provider", "Data", "SiteURL"],
  identity_unlinked: ["Email", "Provider", "Data", "SiteURL"],
  mfa_factor_enrolled: ["Email", "FactorType", "Data", "SiteURL"],
  mfa_factor_unenrolled: ["Email", "FactorType", "Data", "SiteURL"],
};

// Types accepted by app/auth/confirm/route.ts.
const confirmTypes = ["email_change", "invite", "recovery"];

// The Supabase CLI reads template paths from the project root but notification
// paths from the supabase/ folder, so each kind is written differently.
const pathPrefix = { template: "./supabase/templates/", notification: "./templates/" };
const sections = [...config.matchAll(/\[auth\.email\.(template|notification)\.([a-z_]+)\][^[]*?content_path = "([^"]+)"/g)]
  .map(([, kind, name, contentPath]) => {
    const prefix = pathPrefix[kind as keyof typeof pathPrefix];
    const path = contentPath.startsWith(prefix) ? `supabase/templates/${contentPath.slice(prefix.length)}` : contentPath;
    return { name, contentPath, prefix, html: existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "", path };
  });

describe("email templates", () => {
  it("registers every Supabase email", () => {
    expect(sections.map((section) => section.name).sort()).toEqual(Object.keys(allowed).sort());
    for (const { contentPath, prefix, path } of sections) {
      expect(contentPath.startsWith(prefix), contentPath).toBe(true);
      expect(existsSync(join(root, path)), path).toBe(true);
    }
  });

  it.each(sections.map((section) => [section.name, section] as const))("%s uses only its documented variables", (name, { html }) => {
    const used = [...html.matchAll(/\{\{\s*\.(\w+)\s*\}\}/g)].map(([, variable]) => variable);
    for (const variable of used) expect(allowed[name], `{{ .${variable} }}`).toContain(variable);
  });

  it.each(sections.map((section) => [section.name, section] as const))("%s links only to working confirm URLs", (_name, { html }) => {
    const links = [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href);
    for (const link of links.filter((href) => href.includes("/auth/confirm") || href.includes(".RedirectTo"))) {
      expect(link).toContain("token_hash={{ .TokenHash }}");
      expect(confirmTypes).toContain(/type=([a-z_]+)/.exec(link)?.[1]);
    }
  });

  it.each(sections.map((section) => [section.name, section] as const))("%s mentions a button only when it has one", (_name, { html }) => {
    if (/\bbutton\b/.test(html.slice(html.indexOf("<body")))) expect(html).toContain('class="em-btn"');
  });

  // A link would let a mail scanner, or a member who never signed up, activate
  // an account whose password somebody else chose.
  it.each(["recovery", "confirmation", "magic_link"])("sends %s as a code matching the code form, never a link", (name) => {
    const html = sections.find((section) => section.name === name)!.html;
    // Once only, right after words that name it, so mail apps can tell which number is the code.
    expect(html.match(/\{\{ \.Token \}\}/g)).toHaveLength(1);
    expect(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).toMatch(/Your BRAKMASRA [a-z -]+ code \{\{ \.Token \}\}/);
    expect(html).not.toMatch(/TokenHash|RedirectTo|ConfirmationURL|\/auth\/confirm/);
    expect(config).toMatch(new RegExp(`\\[auth\\.email\\][^[]*otp_length = ${RESET_CODE_LENGTH}\\b`));
  });

  // Subjects show on lock screens and in the inbox list.
  it("never puts a code in a subject", () => {
    const subjects = [...config.matchAll(/^subject = "(.*)"$/gm)].map(([, subject]) => subject);
    expect(subjects).toHaveLength(sections.length);
    for (const subject of subjects) expect(subject).not.toContain("{{");
  });
});
