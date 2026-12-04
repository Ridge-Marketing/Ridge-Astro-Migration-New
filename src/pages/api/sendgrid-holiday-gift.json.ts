import type { APIRoute } from 'astro';
import { getSecret } from 'astro:env/server';

/**
 * Holiday Gift order form (/holiday-gift/) → plain-text + HTML email.
 * No SendGrid dynamic template: the order fields are listed in the body.
 */
export const prerender = false;

function allowedEmails(): string[] {
  try {
    const list = JSON.parse(getSecret('HOLIDAY_EMAILS') || '[]');
    return Array.isArray(list) ? list.map((e) => String(e).trim().toLowerCase()) : [];
  } catch {
    console.error('[sendgrid-holiday-gift] HOLIDAY_EMAILS is not valid JSON');
    return [];
  }
}

const FIELDS: [key: string, label: string][] = [
  ['size',     'Size'],
  ['name',     'Full Name'],
  ['email',    'Email'],
  ['address1', 'Shipping Address Line 1'],
  ['address2', 'Shipping Address Line 2'],
  ['city',     'City'],
  ['state',    'State'],
  ['zip',      'ZIP'],
];

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const POST: APIRoute = async ({ request }) => {
  try {
    const body  = await request.json();
    const order = JSON.parse(body.message ?? '{}');
    const email = String(order.email ?? '').trim().toLowerCase();

    if (!allowedEmails().includes(email)) {
      return json({ error: 'Your email is not on our approved list.', notApproved: true }, 403);
    }

    const missing = FIELDS.filter(([k]) => k !== 'address2' && !String(order[k] ?? '').trim());
    if (missing.length) {
      return json({ error: `Missing: ${missing.map(([, l]) => l).join(', ')}` }, 400);
    }

    const rows = FIELDS.map(([k, label]) => [label, String(order[k] ?? '').trim()] as const);
    const text = rows.map(([l, v]) => `${l}: ${v}`).join('\n');
    const html = `<table cellpadding="6">${rows
      .map(([l, v]) => `<tr><td><strong>${escapeHtml(l)}</strong></td><td>${escapeHtml(v)}</td></tr>`)
      .join('')}</table>`;

    const SENDGRID_API_KEY = getSecret('SENDGRID_API_KEY');
    if (!SENDGRID_API_KEY) {
      console.log('[sendgrid-holiday-gift] No SENDGRID_API_KEY — logging order:\n' + text);
      return json({ error: '' });
    }

    const subject = `Holiday Gift Order - ${order.name} (${order.size})`;
    const res     = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method:  'POST',
      headers: {
        Authorization:  `Bearer ${SENDGRID_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [
          {
            // to: [{ email: 'aquincy@ridgemarketing.com', name: 'Andrea Quincy' }],
            // cc: [
            //   { email: 'rquincy@ridgemarketing.com', name: 'Rob Quincy' },
            //   { email: 'dev@ridgemarketing.com', name: 'Developers' },
            //   { email: 'chase@ridgemarketing.com', name: 'Chase' },
            // ],
            to: [{ email: 'dev@ridgemarketing.com', name: 'Dev' }],
          }
        ],
        subject: subject,
        from:     { email: 'noreply@ridgemarketing.com', name: 'No Reply' },
        reply_to: { email: order.email },
        content:  [
          { type: 'text/plain', value: text },
          { type: 'text/html',  value: html },
        ],
      }),
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error('[sendgrid-holiday-gift] SendGrid error:', res.status, errorText);
      return json({ error: errorText }, res.status);
    }

    return json({ error: '', order: Object.fromEntries(FIELDS.map(([k]) => [k, String(order[k] ?? '').trim()])) });

  } catch (error: any) {
    console.error('[sendgrid-holiday-gift] Error:', error);
    return json({ error: error.message }, 500);
  }
};
