import { randomUUID } from 'node:crypto';
import { Hono, type Context } from 'hono';
import type pg from 'pg';
import { config } from './config';
import { isUniqueViolation, pool, transaction } from './db';
import { newEntryCode, qrLink, qrToken, randomToken, safeEqual, sha256, shuffle } from './crypto';
import { currentPeriod, periodRange } from './period';
import { packs, questions } from './questions';
import { clientIp, rateLimit } from './rate-limit';

/**
 * Player API used by the app. The server is the only judge:
 * it deals the questions, shuffles the answers, times every question
 * and decides whether a session earns a draw entry.
 */
export const api = new Hono();

const LIMIT_MS = config.questionTimeLimitS * 1000;
const HARD_LIMIT_MS = (config.questionTimeLimitS + config.networkGraceS) * 1000;

interface SessionRow {
  id: string;
  token_hash: string;
  pack_id: string;
  period: string;
  finished_at: Date | null;
  correct_count: number | null;
  total: number;
}

interface QuestionRow {
  position: number;
  question_id: string;
  answer_order: number[];
  shown_at: Date | null;
}

const error = (c: Context, code: string, status: 400 | 401 | 403 | 404 | 409) => c.json({ error: code }, status);

async function readJson(c: Context): Promise<Record<string, unknown> | null> {
  try {
    const body = await c.req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Loads and locks the session if the bearer token matches. */
async function authSession(c: Context, client: pg.PoolClient): Promise<SessionRow | null> {
  const id = c.req.param('id') ?? '';
  const token = c.req.header('authorization')?.replace(/^Bearer /, '') ?? '';
  if (!/^[0-9a-f-]{36}$/.test(id) || !token) return null;
  const { rows } = await client.query<SessionRow>('SELECT * FROM sessions WHERE id = $1 FOR UPDATE', [id]);
  const session = rows[0];
  if (!session || !safeEqual(session.token_hash, sha256(token))) return null;
  return session;
}

interface Result {
  correct: number;
  total: number;
  period: string;
  drawFrom: string;
  entryCode: string | null;
  claimed: boolean;
  drawClosed: boolean;
}

async function resultFor(client: pg.PoolClient, session: SessionRow): Promise<Result> {
  const { rows } = await client.query<{ code: string; email: string | null; email_deleted_at: Date | null; drawn: boolean }>(
    `SELECT e.code, e.email, e.email_deleted_at, (d.period IS NOT NULL) AS drawn
       FROM entries e LEFT JOIN draws d ON d.period = e.period
      WHERE e.session_id = $1`,
    [session.id]
  );
  const entry = rows[0];
  return {
    correct: session.correct_count ?? 0,
    total: session.total,
    period: session.period,
    drawFrom: periodRange(session.period).drawFrom,
    entryCode: entry?.code ?? null,
    claimed: Boolean(entry && (entry.email || entry.email_deleted_at)),
    drawClosed: Boolean(entry?.drawn),
  };
}

/** Closes the session once every question is answered; a perfect score earns a draw entry. */
async function finishSession(client: pg.PoolClient, session: SessionRow): Promise<Result> {
  const { rows } = await client.query<{ correct: number }>(
    `SELECT count(*) FILTER (WHERE outcome = 'correct')::int AS correct FROM session_questions WHERE session_id = $1`,
    [session.id]
  );
  const correct = rows[0].correct;
  await client.query('UPDATE sessions SET finished_at = now(), correct_count = $2 WHERE id = $1', [session.id, correct]);
  session.correct_count = correct;
  session.finished_at = new Date();
  if (correct === session.total) {
    await client.query(
      'INSERT INTO entries (code, session_id, pack_id, period) VALUES ($1, $2, $3, $4) ON CONFLICT (session_id) DO NOTHING',
      [newEntryCode(), session.id, session.pack_id, session.period]
    );
  }
  return resultFor(client, session);
}

/**
 * Returns the first unanswered question, starting its timer on first view.
 * Questions whose time ran out on the server (e.g. app was closed) are marked as timeouts.
 */
async function currentQuestion(client: pg.PoolClient, session: SessionRow): Promise<(QuestionRow & { remainingMs: number }) | null> {
  for (;;) {
    const { rows } = await client.query<QuestionRow>(
      `SELECT position, question_id, answer_order, shown_at FROM session_questions
        WHERE session_id = $1 AND answered_at IS NULL ORDER BY position LIMIT 1`,
      [session.id]
    );
    const row = rows[0];
    if (!row) return null;

    if (!row.shown_at) {
      const updated = await client.query<{ shown_at: Date }>(
        'UPDATE session_questions SET shown_at = now() WHERE session_id = $1 AND position = $2 RETURNING shown_at',
        [session.id, row.position]
      );
      row.shown_at = updated.rows[0].shown_at;
    }

    const elapsed = Date.now() - row.shown_at.getTime();
    if (elapsed <= HARD_LIMIT_MS) return { ...row, remainingMs: Math.max(0, LIMIT_MS - elapsed) };

    await client.query(
      `UPDATE session_questions SET answered_at = now(), outcome = 'timeout' WHERE session_id = $1 AND position = $2`,
      [session.id, row.position]
    );
  }
}

function questionPayload(row: QuestionRow & { remainingMs: number }, total: number) {
  const q = questions[row.question_id];
  const reorder = (list: string[]) => row.answer_order.map((i) => list[i]);
  return {
    position: row.position,
    total,
    remainingMs: row.remainingMs,
    timeLimitS: config.questionTimeLimitS,
    question: {
      text: q.question,
      image: q.image ?? null,
      answers: { et: reorder(q.answers.et), en: reorder(q.answers.en) },
    },
  };
}

/* ── Routes ─────────────────────────────────────────────────────────── */

api.use('*', rateLimit('api', 600, 60_000));

/** Start a pack. Requires this week's QR token; each install may play each pack once. */
api.post('/sessions', rateLimit('sessions', 120, 10 * 60_000), async (c) => {
  const body = await readJson(c);
  const packId = String(body?.packId ?? '').toUpperCase();
  const token = String(body?.qrToken ?? '');
  const installId = String(body?.installId ?? '');
  const pack = packs[packId];

  if (!pack) return error(c, 'unknown_pack', 404);
  if (!/^[A-Za-z0-9-]{16,64}$/.test(installId)) return error(c, 'bad_install_id', 400);

  const period = currentPeriod();
  if (!safeEqual(qrToken(pack.id, period), token)) return error(c, 'invalid_qr', 403);

  const sessionId = randomUUID();
  const sessionToken = randomToken();
  const dealt = shuffle(pack.questionPool).slice(0, pack.ask);

  try {
    await transaction(async (client) => {
      await client.query(
        'INSERT INTO sessions (id, token_hash, install_id, pack_id, period, ip, total) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [sessionId, sha256(sessionToken), installId, pack.id, period, clientIp(c), dealt.length]
      );
      for (const [position, questionId] of dealt.entries()) {
        const order = shuffle(questions[questionId].answers.en.map((_, i) => i));
        await client.query(
          'INSERT INTO session_questions (session_id, position, question_id, answer_order) VALUES ($1, $2, $3, $4)',
          [sessionId, position, questionId, order]
        );
      }
    });
  } catch (err) {
    if (isUniqueViolation(err)) return error(c, 'already_played', 409);
    throw err;
  }

  return c.json({
    sessionId,
    sessionToken,
    total: dealt.length,
    timeLimitS: config.questionTimeLimitS,
    pack: { id: pack.id, title: pack.title },
  });
});

/** Session status; used when a pack is re-opened (shows the result again). */
api.get('/sessions/:id', async (c) =>
  transaction(async (client) => {
    const session = await authSession(c, client);
    if (!session) return error(c, 'unauthorized', 401);
    if (!session.finished_at) return c.json({ finished: false, total: session.total });
    return c.json({ finished: true, result: await resultFor(client, session) });
  })
);

/** The current question (starts its timer on first request; re-requesting does not reset it). */
api.post('/sessions/:id/question', async (c) =>
  transaction(async (client) => {
    const session = await authSession(c, client);
    if (!session) return error(c, 'unauthorized', 401);
    if (session.finished_at) return c.json({ finished: true, result: await resultFor(client, session) });

    const row = await currentQuestion(client, session);
    if (!row) return c.json({ finished: true, result: await finishSession(client, session) });
    return c.json({ finished: false, ...questionPayload(row, session.total) });
  })
);

/**
 * Answer the current question. `choice` is the displayed index, or null with
 * reason "timeout" / "left_app" (leaving the app counts as a wrong answer).
 * Only right/wrong is returned, never the correct option.
 */
api.post('/sessions/:id/answer', async (c) => {
  const body = await readJson(c);
  return transaction(async (client) => {
    const session = await authSession(c, client);
    if (!session) return error(c, 'unauthorized', 401);
    if (session.finished_at) return error(c, 'finished', 409);

    const { rows } = await client.query<QuestionRow>(
      `SELECT position, question_id, answer_order, shown_at FROM session_questions
        WHERE session_id = $1 AND answered_at IS NULL ORDER BY position LIMIT 1`,
      [session.id]
    );
    const row = rows[0];
    if (!row || row.position !== body?.position) return error(c, 'out_of_order', 409);
    if (!row.shown_at) return error(c, 'not_shown', 409);

    const choice = body?.choice;
    const elapsed = Date.now() - row.shown_at.getTime();
    let outcome: 'correct' | 'wrong' | 'timeout' | 'left_app';

    if (choice === null || choice === undefined) {
      outcome = body?.reason === 'left_app' ? 'left_app' : 'timeout';
    } else if (!Number.isInteger(choice) || (choice as number) < 0 || (choice as number) >= row.answer_order.length) {
      return error(c, 'bad_choice', 400);
    } else if (elapsed > HARD_LIMIT_MS) {
      outcome = 'timeout';
    } else {
      outcome = row.answer_order[choice as number] === questions[row.question_id].correctAnswer ? 'correct' : 'wrong';
    }

    await client.query(
      'UPDATE session_questions SET answered_at = now(), choice = $3, outcome = $4 WHERE session_id = $1 AND position = $2',
      [session.id, row.position, typeof choice === 'number' ? choice : null, outcome]
    );

    const remaining = await client.query('SELECT 1 FROM session_questions WHERE session_id = $1 AND answered_at IS NULL LIMIT 1', [session.id]);
    const finished = remaining.rowCount === 0;
    return c.json({
      correct: outcome === 'correct',
      outcome,
      finished,
      result: finished ? await finishSession(client, session) : null,
    });
  });
});

/** Join the week's draw with an email address. Consent is mandatory; one entry per email per week. */
api.post('/sessions/:id/claim', rateLimit('claim', 60, 10 * 60_000), async (c) => {
  const body = await readJson(c);
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (body?.consent !== true) return error(c, 'consent_required', 400);
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return error(c, 'bad_email', 400);

  return transaction(async (client) => {
    const session = await authSession(c, client);
    if (!session) return error(c, 'unauthorized', 401);

    const { rows } = await client.query<{ id: number; period: string; email: string | null; email_deleted_at: Date | null }>(
      'SELECT id, period, email, email_deleted_at FROM entries WHERE session_id = $1 FOR UPDATE',
      [session.id]
    );
    const entry = rows[0];
    if (!entry) return error(c, 'no_entry', 404);
    if (entry.email || entry.email_deleted_at) return error(c, 'already_claimed', 409);
    // Checked after taking the row lock (fresh snapshot), so a claim can't slip in while a draw runs.
    const drawn = await client.query('SELECT 1 FROM draws WHERE period = $1', [entry.period]);
    if (drawn.rowCount) return error(c, 'draw_closed', 409);

    try {
      await client.query('SAVEPOINT claim');
      await client.query('UPDATE entries SET email = $2, consent_at = now() WHERE id = $1', [entry.id, email]);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      await client.query('ROLLBACK TO SAVEPOINT claim');
      return error(c, 'email_already_entered', 409);
    }
    return c.json({ ok: true, result: await resultFor(client, session) });
  });
});

/** Development only: this week's QR links, so the app's home screen can open packs without scanning. */
api.get('/dev/links', (c) => {
  if (config.isProduction) return c.notFound();
  const period = currentPeriod();
  return c.json({
    period,
    packs: Object.values(packs).map((p) => ({ id: p.id, title: p.title, link: qrLink(p.id, period), token: qrToken(p.id, period) })),
  });
});

api.get('/health', async (c) => {
  await pool.query('SELECT 1');
  return c.json({ ok: true, period: currentPeriod() });
});
