/**
 * The shell of the Supabase emails (supabase/templates/*.html), for emails the site sends itself.
 * tests/email-html.test.ts keeps the two alike.
 */
const STYLE = ":root{color-scheme:light dark;supported-color-schemes:light dark;}@media (prefers-color-scheme: dark){.em-bg{background:#121212 !important;}.em-ink{color:#f1f0ec !important;}.em-text{color:#c9c6c0 !important;}.em-muted{color:#8f8b85 !important;}.em-btn{background:#f1f0ec !important;}.em-btn-link{color:#111111 !important;}.em-rule{border-color:#2a2a2a !important;}.em-box{background:#1d1d1d !important;border-color:#333333 !important;}}[data-ogsb] .em-bg{background:#121212 !important;}[data-ogsc] .em-ink{color:#f1f0ec !important;}[data-ogsc] .em-text{color:#c9c6c0 !important;}[data-ogsc] .em-muted{color:#8f8b85 !important;}[data-ogsb] .em-btn{background:#f1f0ec !important;}[data-ogsc] .em-btn-link{color:#111111 !important;}[data-ogsc] .em-rule{border-color:#2a2a2a !important;}[data-ogsb] .em-box{background:#1d1d1d !important;border-color:#333333 !important;}";
const FONT = "font-family:Arial,Helvetica,sans-serif;";
const SINHALA = "font-family:'Noto Sans Sinhala','Nirmala UI','Iskoola Pota',Arial,sans-serif;";

export type EmailContent = {
  heading: string;
  intro: string;
  code?: { label: string; value: string };
  button?: { label: string; url: string };
  link?: { before: string; label: string; url: string };
  sinhala: string;
  note: string;
};

function escape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function emailHtml({ heading, intro, code, button, link, sinhala, note }: EmailContent) {
  const table = '<table role="presentation" cellpadding="0" cellspacing="0" border="0"';
  const parts = [
    `<h1 class="em-ink" style="margin:0 0 12px;${FONT}font-size:22px;line-height:1.3;color:#111111;">${escape(heading)}</h1>`,
    `<p class="em-text" style="margin:0 0 16px;${FONT}font-size:15px;line-height:1.6;color:#444444;">${escape(intro)}</p>`,
    code && `${table} style="margin:8px 0 8px;"><tr><td class="em-box" style="padding:16px 24px;border-radius:10px;background:#f4f4f2;border:1px solid #e4e4e0;">
<p class="em-muted" style="margin:0 0 6px;${FONT}font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#888888;">${escape(code.label)}</p>
<p class="em-ink" style="margin:0;font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:10px;color:#111111;-webkit-user-select:all;user-select:all;">${escape(code.value)}</p>
</td></tr></table>`,
    button && `${table} style="margin:8px 0 8px;"><tr><td class="em-btn" style="border-radius:8px;background:#111111;"><a class="em-btn-link" href="${escape(button.url)}" style="display:inline-block;padding:14px 24px;${FONT}font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">${escape(button.label)}</a></td></tr></table>`,
    link && `<p class="em-text" style="margin:16px 0 0;${FONT}font-size:15px;line-height:1.6;color:#444444;">${escape(link.before)} <a class="em-ink" href="${escape(link.url)}" style="color:#111111;">${escape(link.label)}</a></p>`,
    `<p class="em-text" style="margin:16px 0 0;${SINHALA}font-size:14px;line-height:1.8;color:#444444;">${escape(sinhala)}</p>`,
    `<p class="em-muted" style="margin:20px 0 0;${FONT}font-size:13px;line-height:1.7;color:#888888;">${escape(note)}</p>`,
  ].filter(Boolean);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<style>${STYLE}</style>
</head>
<body class="em-bg" style="margin:0;padding:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-bg" style="background:#ffffff;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:480px;">
<tr><td style="padding:0 4px 24px;">
${table}><tr>
<td style="padding-right:10px;"><img src="https://brakmasra.com/images/email-logo.png" width="32" height="32" alt="" style="display:block;border:0;border-radius:8px;"></td>
<td class="em-ink" style="${FONT}font-size:13px;font-weight:900;letter-spacing:3px;color:#111111;">BRAKMASRA</td>
</tr></table>
</td></tr>
<tr><td style="padding:0 4px 24px;">
${parts.join("\n")}
</td></tr>
<tr><td class="em-muted em-rule" style="padding:20px 8px 0;${FONT}font-size:12px;line-height:1.7;color:#888888;text-align:center;border-top:1px solid #eeeeee;">
Need help? <a class="em-ink" href="mailto:support@brakmasra.com" style="color:#111111;text-decoration:underline;">support@brakmasra.com</a><br>
BRAKMASRA &middot; Sri Lanka &middot; <a class="em-muted" href="https://brakmasra.com/privacy" style="color:#888888;">Privacy</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}
