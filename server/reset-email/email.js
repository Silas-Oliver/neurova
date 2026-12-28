// The email itself. Tables and inline styles, because mail programs ignore most CSS.

const safe = value => value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const FONT = "font-family:'IBM Plex Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;";

export const subject = 'Reset your Neurova password';

export const html = (email, link) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light">
<title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#f4f6f4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f6f4;">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
<tr><td align="center" style="padding-bottom:20px;">
<img src="https://neurovatech.me/icons/touch-192.png" width="48" height="48" alt="Neurova" style="display:block;border:0;border-radius:11px;">
</td></tr>
<tr><td align="center" style="background:#ffffff;border:1px solid #dde3df;border-radius:14px;padding:36px 28px;${FONT}color:#1c2b27;">
<h1 style="margin:0 0 12px;font-size:26px;line-height:1.2;font-weight:600;">Reset your password</h1>
<p style="margin:0 0 26px;font-size:16px;line-height:1.55;color:#5a6b65;">Choose a new password for<br><b style="color:#1c2b27;font-weight:600;">${safe(email)}</b></p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#2f6e63" style="border-radius:100px;">
<a href="${safe(link)}" style="display:inline-block;padding:15px 30px;${FONT}font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:100px;">Reset your password</a>
</td></tr></table>
<p style="margin:26px 0 0;font-size:14px;line-height:1.55;color:#5a6b65;">The link works once, and only for a short time.</p>
</td></tr>
<tr><td align="center" style="padding:20px 12px 0;${FONT}font-size:13px;line-height:1.55;color:#5a6b65;">
If you didn't ask to reset your password, you can ignore this email.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

export const text = (email, link) => `Reset your password

Choose a new password for ${email}:
${link}

The link works once, and only for a short time.

If you didn't ask to reset your password, you can ignore this email.

Neurova
`;
