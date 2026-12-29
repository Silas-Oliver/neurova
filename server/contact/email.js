// The email we receive for each message. Tables and inline styles, because mail programs
// ignore most CSS. It matches the password reset email in server/reset-email.

const safe = value => value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const FONT = "font-family:'IBM Plex Sans',-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;";
const when = at => new Date(at).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// The clinic site heads what it sends with one of these lines (clinics/src). They are read here,
// and not the address it came from, because the hourly run has only the saved message to go by.
const HEADED = {
  'Clinician message': 'Neurova for Clinics | New Message',
  'Therapist license to check': 'Neurova | Therapist License to Check'
};
export const subject = ({ message }) => {
  const [first, ...rest] = message.split(/\r?\n/);
  return (rest.length && Object.hasOwn(HEADED, first) && HEADED[first]) || 'Neurova | New Message';
};

// The name and the message go first and unseen, so the inbox shows them beside the subject.
export const html = ({ name, email, message, at }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light">
<title>${safe(subject({ message }))}</title>
</head>
<body style="margin:0;padding:0;background:#f4f6f4;">
<div style="display:none;max-height:0;overflow:hidden;">${safe(`${name}: ${message.slice(0, 140)}`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f6f4;">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td align="center" style="padding-bottom:20px;">
<img src="https://neurovatech.me/icons/touch-192.png" width="48" height="48" alt="Neurova" style="display:block;border:0;border-radius:11px;">
</td></tr>
<tr><td align="left" style="background:#ffffff;border:1px solid #dde3df;border-radius:14px;padding:32px 28px;${FONT}color:#1c2b27;">
<h1 style="margin:0 0 4px;font-size:24px;line-height:1.25;font-weight:600;word-break:break-word;">${safe(name)}</h1>
<p style="margin:0;font-size:15px;line-height:1.5;word-break:break-word;"><a href="mailto:${safe(encodeURI(email))}" style="color:#2f6e63;">${safe(email)}</a></p>
<p style="margin:24px 0 0;padding-top:24px;border-top:1px solid #dde3df;font-size:16px;line-height:1.6;word-break:break-word;">${safe(message).replace(/\r?\n/g, '<br>')}</p>
</td></tr>
<tr><td align="center" style="padding:20px 12px 0;${FONT}font-size:13px;line-height:1.55;color:#5a6b65;">
Sent ${when(at)}. Reply to this email to answer ${safe(name)}.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

export const text = ({ name, email, message, at }) => `${name}
${email}

${message}

Sent ${when(at)}. Reply to this email to answer ${name}.
`;
