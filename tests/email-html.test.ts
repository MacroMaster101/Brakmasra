import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { emailHtml } from "@/lib/email-html";

const content = { heading: "Heading", intro: "Intro", code: { label: "Code", value: "123456" }, sinhala: "සිංහල", note: "Note" };
const template = readFileSync("supabase/templates/confirmation.html", "utf8");
const squash = (html: string) => html.replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();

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
    const html = emailHtml({ ...content, heading: "<script>", note: '<img src="x">' });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain('<img src="x">');
  });
});
