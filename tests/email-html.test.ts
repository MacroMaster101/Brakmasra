import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/send-email", () => ({ sendEmail: send }));

import { emailHtml } from "@/lib/email-html";
import { sendExistingAccountEmail } from "@/lib/existing-account-email";

const content = { heading: "Heading", intro: "Intro", sinhala: "සිංහල", note: "Note" };
const template = readFileSync("supabase/templates/confirmation.html", "utf8");
const squash = (html: string) => html.replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();

beforeEach(() => { send.mockReset().mockResolvedValue(true); });

describe("emails the site sends itself", () => {
  it("share the header, footer and dark mode of the Supabase emails", () => {
    const html = squash(emailHtml(content));
    const supabase = squash(template);
    const style = /<style>.*?<\/style>/.exec(supabase)![0];
    const header = supabase.slice(supabase.indexOf("<body"), supabase.indexOf("<h1"));
    const footer = supabase.slice(supabase.lastIndexOf('<tr><td class="em-muted em-rule"'));
    for (const part of [style, header, footer]) expect(html).toContain(part);
  });

  it("escape everything put into them", () => {
    const html = emailHtml({ ...content, heading: "<script>", button: { label: "Go", url: 'https://a.test/"onload="x' } });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('"onload="');
  });

  it("offer an existing member both sign-in and a password reset", async () => {
    await sendExistingAccountEmail("member@example.com");
    const { text, html } = send.mock.lastCall![0];
    for (const path of ["/login", "/forgot-password"]) {
      expect(text).toContain(path);
      expect(html).toContain(`${path}"`);
    }
  });
});
