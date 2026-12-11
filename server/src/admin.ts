import { randomInt } from 'node:crypto';
import { Hono, type Context, type Next } from 'hono';
import { csrf } from 'hono/csrf';
import QRCode from 'qrcode';
import { config } from './config';
import { adminLog, pool, transaction } from './db';
import { csrfToken, isEntryCodeSigned, normalizeEntryCode, qrLink, safeEqual } from './crypto';
import { currentPeriod, isEnded, isValidPeriod, nextPeriod, periodRange } from './period';
import { packs } from './questions';
import { clientIp, failureLimiter } from './rate-limit';

/**
 * Staff admin: weekly draw, code lookup, printable QR codes and an action log.
 * Protected by HTTP Basic auth (use HTTPS in production), brute-force lockout,
 * and CSRF checks (Origin header + per-form token) on every POST.
 */
export const admin = new Hono();

/* ── Auth ──────────────────────────────────────────────────────────── */

const loginFailures = failureLimiter(10, 15 * 60_000);

async function basicAuth(c: Context, next: Next) {
  const ip = clientIp(c);
  if (loginFailures.isBlocked(ip)) return c.text('Too many failed logins. Try again later.', 429);

  const header = c.req.header('authorization') ?? '';
  const decoded = header.startsWith('Basic ') ? Buffer.from(header.slice(6), 'base64').toString('utf8') : '';
  const sep = decoded.indexOf(':');
  const user = decoded.slice(0, sep);
  const password = decoded.slice(sep + 1);

  if (sep < 0 || !safeEqual(user, config.adminUser) || !safeEqual(password, config.adminPassword)) {
    if (header) {
      loginFailures.recordFailure(ip);
      await adminLog(ip, 'login_failed', { user: user.slice(0, 64) });
    }
    c.header('WWW-Authenticate', 'Basic realm="Museum quiz admin", charset="UTF-8"');
    return c.text('Authentication required', 401);
  }
  await next();
}

admin.use('*', basicAuth);
admin.use('*', csrf());
admin.use('*', async (c, next) => {
  if (c.req.method === 'POST') {
    const form = await c.req.parseBody();
    if (!safeEqual(String(form._csrf ?? ''), csrfToken())) return c.text('Invalid form token', 403);
  }
  await next();
});

/* ── HTML helpers ──────────────────────────────────────────────────── */

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const fmt = (date: Date | null | undefined) =>
  date ? new Intl.DateTimeFormat('et-EE', { timeZone: config.timeZone, dateStyle: 'short', timeStyle: 'medium' }).format(date) : '—';

const csrfField = () => `<input type="hidden" name="_csrf" value="${esc(csrfToken())}">`;

function page(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Museum quiz admin</title>
<style>
  :root { --black:#000; --white:#fff; --gray:#d9d9d9; --green:#00873e; --red:#d7261e; }
  * { box-sizing:border-box; border-radius:0 !important; }
  body { margin:0; font:15px/1.5 system-ui, sans-serif; color:var(--black); background:var(--white); }
  header { background:var(--black); color:var(--white); padding:20px 28px; display:flex; gap:24px; align-items:baseline; flex-wrap:wrap; }
  header strong { font-size:20px; font-weight:900; text-transform:uppercase; letter-spacing:-.3px; margin-right:auto; }
  header a { color:var(--white); text-decoration:none; font-size:12px; font-weight:800; letter-spacing:2px; text-transform:uppercase; }
  header a:hover { text-decoration:underline; }
  main { padding:28px; max-width:1100px; }
  h1 { font-size:28px; font-weight:900; margin:0 0 20px; }
  h2 { font-size:12px; font-weight:800; letter-spacing:3px; text-transform:uppercase; margin:32px 0 12px; }
  .card { border:3px solid var(--black); padding:20px; margin-bottom:16px; }
  .card.gray { background:var(--gray); border-color:var(--gray); }
  .stat { font-size:44px; font-weight:900; line-height:1; }
  .row { display:flex; gap:16px; flex-wrap:wrap; }
  .row > .card { flex:1 1 200px; }
  table { border-collapse:collapse; width:100%; }
  th, td { text-align:left; padding:10px; border-bottom:2px solid var(--black); vertical-align:top; }
  th { font-size:11px; letter-spacing:2px; text-transform:uppercase; background:var(--black); color:var(--white); }
  code, .mono { font-family:ui-monospace, Menlo, Consolas, monospace; }
  .tag { display:inline-block; padding:2px 8px; font-size:11px; font-weight:800; letter-spacing:1px; text-transform:uppercase; border:2px solid var(--black); }
  .tag.black { background:var(--black); color:var(--white); }
  .tag.green { background:var(--green); color:var(--white); border-color:var(--black); }
  .tag.red { background:var(--red); color:var(--white); border-color:var(--black); }
  input[type=text], input:not([type]) { font:inherit; padding:8px 10px; border:2px solid var(--black); min-width:0; }
  button { font:inherit; font-size:12px; font-weight:800; letter-spacing:2px; text-transform:uppercase; padding:10px 16px; border:2px solid var(--black); background:var(--black); color:var(--white); cursor:pointer; }
  button.secondary { background:var(--white); color:var(--black); }
  form.inline { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
  .muted { font-size:13px; }
  .qr-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:16px; }
  .qr { border:3px solid var(--black); padding:16px; page-break-inside:avoid; }
  .qr svg { width:100%; height:auto; display:block; }
  .qr .big { font-size:40px; font-weight:900; line-height:1; }
  @media print { header, .no-print { display:none; } main { padding:0; } }
</style></head><body>
<header><strong>Museum quiz admin</strong>
  <a href="/admin">Draws</a><a href="/admin/lookup">Look up code</a><a href="/admin/qr">QR codes</a><a href="/admin/log">Log</a>
</header>
<main>${body}</main></body></html>`;
}

/* ── Dashboard ─────────────────────────────────────────────────────── */

interface PeriodStats {
  period: string;
  entries: number;
  in_draw: number;
  sessions: number;
  winner_code: string | null;
  winner_email: string | null;
  entry_count: number | null;
  drawn_at: Date | null;
  drawn_by: string | null;
  witness: string | null;
  prize_handed_over_at: Date | null;
  drawn: boolean;
}

admin.get('/', async (c) => {
  const now = currentPeriod();
  const { rows } = await pool.query<PeriodStats>(
    `WITH periods AS (
       SELECT period FROM sessions UNION SELECT period FROM draws UNION SELECT $1::text
     )
     SELECT p.period,
            (SELECT count(*)::int FROM sessions s WHERE s.period = p.period) AS sessions,
            (SELECT count(*)::int FROM entries e WHERE e.period = p.period) AS entries,
            (SELECT count(*)::int FROM entries e WHERE e.period = p.period AND (e.email IS NOT NULL OR e.email_deleted_at IS NOT NULL)) AS in_draw,
            d.period IS NOT NULL AS drawn, d.entry_count, d.drawn_at, d.drawn_by, d.witness, d.prize_handed_over_at,
            w.code AS winner_code, w.email AS winner_email
       FROM periods p
       LEFT JOIN draws d ON d.period = p.period
       LEFT JOIN entries w ON w.id = d.winner_entry_id
      ORDER BY p.period DESC`,
    [now]
  );

  const current = rows.find((r) => r.period === now)!;
  const range = periodRange(now);

  const drawCell = (r: PeriodStats) => {
    if (r.drawn) {
      if (!r.winner_code) return `<span class="tag">No entries</span><div class="muted">Drawn ${esc(fmt(r.drawn_at))} by ${esc(r.drawn_by)}</div>`;
      const handover = r.prize_handed_over_at
        ? `<span class="tag green">Prize handed over</span> <span class="muted">${esc(fmt(r.prize_handed_over_at))}</span>`
        : `<form class="inline" method="post" action="/admin/handover">${csrfField()}<input type="hidden" name="period" value="${esc(r.period)}">
             <button class="secondary" onclick="return confirm('Mark the prize as handed over? This deletes the winner\\'s email address.')">Prize handed over · delete email</button></form>`;
      return `<div><span class="tag black">Winner</span> <code>${esc(r.winner_code)}</code></div>
        <div>${r.winner_email ? `Contact: <a href="mailto:${esc(r.winner_email)}">${esc(r.winner_email)}</a>` : '<span class="muted">Email deleted</span>'}</div>
        <div class="muted">1 of ${r.entry_count} · drawn ${esc(fmt(r.drawn_at))} by ${esc(r.drawn_by)}${r.witness ? `, witness ${esc(r.witness)}` : ''}</div>
        <div style="margin-top:8px">${handover}</div>`;
    }
    if (!isEnded(r.period)) return `<span class="muted">Draw opens ${esc(periodRange(r.period).drawFrom)}</span>`;
    return `<form class="inline" method="post" action="/admin/draw">${csrfField()}
        <input type="hidden" name="period" value="${esc(r.period)}">
        <input name="drawn_by" placeholder="Drawn by (name)" required maxlength="100">
        <input name="witness" placeholder="Witness (optional)" maxlength="100">
        <button onclick="return confirm('Draw the winner for ${esc(r.period)}? This cannot be undone. Emails of everyone else are deleted.')">Draw winner</button>
      </form>`;
  };

  return c.html(
    page(
      'Draws',
      `<h1>Weekly draws</h1>
      <div class="row">
        <div class="card"><h2 style="margin-top:0">This week</h2><div class="stat">${esc(now)}</div><div class="muted">${esc(range.start)} – ${esc(range.end)}</div></div>
        <div class="card"><h2 style="margin-top:0">Packs started</h2><div class="stat">${current.sessions}</div></div>
        <div class="card"><h2 style="margin-top:0">Perfect scores</h2><div class="stat">${current.entries}</div></div>
        <div class="card"><h2 style="margin-top:0">In the draw</h2><div class="stat">${current.in_draw}</div><div class="muted">Gave email + consent</div></div>
      </div>
      <div class="card gray muted">One prize per week. The draw for a week opens on the Monday after it ends and picks one entry at random from everyone who scored
        100% and gave their email. When the draw runs, all other emails for that week are deleted; the winner's email is deleted once you mark the prize as handed over.</div>
      <h2>All weeks</h2>
      <table><tr><th>Week</th><th>Started</th><th>Perfect</th><th>In draw</th><th>Draw</th></tr>
      ${rows
        .map(
          (r) => `<tr><td><strong>${esc(r.period)}</strong><div class="muted">${esc(periodRange(r.period).start)} – ${esc(periodRange(r.period).end)}</div></td>
          <td>${r.sessions}</td><td>${r.entries}</td><td>${r.in_draw}</td><td>${drawCell(r)}</td></tr>`
        )
        .join('')}
      </table>`
    )
  );
});

/* ── Draw ──────────────────────────────────────────────────────────── */

admin.post('/draw', async (c) => {
  const form = await c.req.parseBody();
  const period = String(form.period ?? '');
  const drawnBy = String(form.drawn_by ?? '').trim().slice(0, 100);
  const witness = String(form.witness ?? '').trim().slice(0, 100) || null;
  if (!isValidPeriod(period) || !isEnded(period)) return c.text('This week has not ended yet.', 400);
  if (!drawnBy) return c.text('"Drawn by" is required.', 400);

  const outcome = await transaction(async (client) => {
    const existing = await client.query('SELECT 1 FROM draws WHERE period = $1', [period]);
    if (existing.rowCount) return null;

    // Lock every entry of the week so a late claim cannot slip in during the draw.
    const { rows } = await client.query<{ id: number; code: string; email: string | null }>(
      'SELECT id, code, email FROM entries WHERE period = $1 ORDER BY id FOR UPDATE',
      [period]
    );
    const eligible = rows.filter((r) => r.email);
    const winner = eligible.length ? eligible[randomInt(eligible.length)] : null;

    await client.query('INSERT INTO draws (period, winner_entry_id, entry_count, drawn_by, witness) VALUES ($1, $2, $3, $4, $5)', [
      period,
      winner?.id ?? null,
      eligible.length,
      drawnBy,
      witness,
    ]);
    // Data minimisation: everyone but the winner loses their stored email immediately.
    await client.query(
      'UPDATE entries SET email = NULL, email_deleted_at = now() WHERE period = $1 AND email IS NOT NULL AND id <> $2',
      [period, winner?.id ?? -1]
    );
    return { winner, eligibleCodes: eligible.map((e) => e.code) };
  });

  if (!outcome) return c.text('This week has already been drawn.', 409);
  await adminLog(clientIp(c), 'draw', {
    period,
    drawnBy,
    witness,
    entryCount: outcome.eligibleCodes.length,
    eligibleCodes: outcome.eligibleCodes,
    winnerCode: outcome.winner?.code ?? null,
  });
  return c.redirect('/admin');
});

admin.post('/handover', async (c) => {
  const form = await c.req.parseBody();
  const period = String(form.period ?? '');
  const updated = await transaction(async (client) => {
    const { rows } = await client.query<{ winner_entry_id: number | null }>(
      'UPDATE draws SET prize_handed_over_at = now() WHERE period = $1 AND prize_handed_over_at IS NULL RETURNING winner_entry_id',
      [period]
    );
    if (!rows[0]) return false;
    await client.query('UPDATE entries SET email = NULL, email_deleted_at = now() WHERE id = $1 AND email IS NOT NULL', [rows[0].winner_entry_id]);
    return true;
  });
  if (updated) await adminLog(clientIp(c), 'prize_handed_over', { period });
  return c.redirect('/admin');
});

/* ── Code lookup ───────────────────────────────────────────────────── */

admin.get('/lookup', async (c) => {
  const input = c.req.query('code') ?? '';
  let result = '';

  if (input) {
    const code = normalizeEntryCode(input);
    if (!isEntryCodeSigned(code)) {
      result = `<div class="card"><span class="tag red">Invalid</span> <code>${esc(code)}</code> is not a genuine entry code (forged or mistyped).</div>`;
    } else {
      const { rows } = await pool.query(
        `SELECT e.*, s.started_at, s.finished_at, s.correct_count, s.total,
                d.winner_entry_id = e.id AS is_winner, d.period IS NOT NULL AS drawn
           FROM entries e JOIN sessions s ON s.id = e.session_id
           LEFT JOIN draws d ON d.period = e.period
          WHERE e.code = $1`,
        [code]
      );
      const e = rows[0];
      await adminLog(clientIp(c), 'lookup', { code, found: Boolean(e) });
      if (!e) {
        result = `<div class="card"><span class="tag red">Not found</span> <code>${esc(code)}</code> has a valid signature but is not in the database.</div>`;
      } else {
        const status = e.is_winner
          ? '<span class="tag green">Winner</span>'
          : e.drawn
            ? '<span class="tag">Not drawn</span>'
            : e.email || e.email_deleted_at
              ? '<span class="tag black">In draw</span>'
              : '<span class="tag">Email not given — not in draw</span>';
        result = `<div class="card"><div style="margin-bottom:12px"><span class="tag green">Genuine</span> ${status}</div>
          <table>
            <tr><td>Code</td><td><code>${esc(e.code)}</code></td></tr>
            <tr><td>Pack / week</td><td>${esc(e.pack_id)} · ${esc(e.period)}</td></tr>
            <tr><td>Score</td><td>${e.correct_count}/${e.total}</td></tr>
            <tr><td>Played</td><td>${esc(fmt(e.started_at))} → ${esc(fmt(e.finished_at))}</td></tr>
            <tr><td>Email</td><td>${e.email ? esc(e.email) : e.email_deleted_at ? `deleted ${esc(fmt(e.email_deleted_at))}` : '—'}</td></tr>
          </table></div>`;
      }
    }
  }

  return c.html(
    page(
      'Look up code',
      `<h1>Look up an entry code</h1>
      <form class="inline" method="get" action="/admin/lookup" style="margin-bottom:20px">
        <input name="code" class="mono" placeholder="XXXX-XXXX-XXXX" value="${esc(input)}" autofocus style="font-size:20px;width:260px">
        <button>Look up</button>
      </form>${result}`
    )
  );
});

/* ── Printable QR codes ────────────────────────────────────────────── */

admin.get('/qr', async (c) => {
  const now = currentPeriod();
  const weeks = [now, nextPeriod(now)];

  const sections = await Promise.all(
    weeks.map(async (period) => {
      const range = periodRange(period);
      const cards = await Promise.all(
        Object.values(packs).map(async (pack) => {
          const link = qrLink(pack.id, period);
          const svg = await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
          return `<div class="qr"><div class="big">${esc(pack.id)}</div>
            <div class="muted">${esc(pack.title.en)} · ${esc(period)}</div>${svg}
            <div class="muted"><strong>Valid ${esc(range.start)} – ${esc(range.end)}</strong></div></div>`;
        })
      );
      return `<h2>${period === now ? 'This week' : 'Next week'} · ${esc(period)} (${esc(range.start)} – ${esc(range.end)})</h2>
        <div class="qr-grid">${cards.join('')}</div>`;
    })
  );

  await adminLog(clientIp(c), 'view_qr', { weeks });
  return c.html(
    page(
      'QR codes',
      `<h1>QR codes</h1>
      <div class="card gray muted no-print">Each pack's code changes every Monday 00:00 (${esc(config.timeZone)}). Print next week's codes in advance
        and swap them at the exhibits before opening on Monday. Old codes stop working automatically. <button class="secondary" onclick="print()">Print</button></div>
      ${sections.join('')}`
    )
  );
});

/* ── Log ───────────────────────────────────────────────────────────── */

admin.get('/log', async (c) => {
  const { rows } = await pool.query('SELECT * FROM admin_log ORDER BY id DESC LIMIT 200');
  return c.html(
    page(
      'Log',
      `<h1>Admin log</h1><table><tr><th>Time</th><th>Action</th><th>IP</th><th>Details</th></tr>
      ${rows.map((r) => `<tr><td>${esc(fmt(r.at))}</td><td><strong>${esc(r.action)}</strong></td><td class="mono">${esc(r.ip)}</td><td class="mono muted">${esc(JSON.stringify(r.details))}</td></tr>`).join('')}
      </table>`
    )
  );
});
