-- Applied on every server start; every statement is idempotent.

-- One play of one pack by one app install.
CREATE TABLE IF NOT EXISTS sessions (
  id            uuid PRIMARY KEY,
  token_hash    text        NOT NULL,           -- sha256 of the bearer token given to the app
  install_id    text        NOT NULL,
  pack_id       text        NOT NULL,
  period        text        NOT NULL,           -- ISO week the QR code belonged to, e.g. 2026-W50
  ip            text,
  started_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz,
  correct_count int,
  total         int         NOT NULL,
  UNIQUE (install_id, pack_id)                  -- each pack once per device
);

-- The questions dealt to a session, in order, with that session's answer shuffle.
CREATE TABLE IF NOT EXISTS session_questions (
  session_id   uuid  NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  position     int   NOT NULL,
  question_id  text  NOT NULL,
  answer_order int[] NOT NULL,                  -- displayed index -> original answer index
  shown_at     timestamptz,                     -- server-side timer start
  answered_at  timestamptz,
  choice       int,                             -- displayed index, NULL if none
  outcome      text CHECK (outcome IN ('correct', 'wrong', 'timeout', 'left_app')),
  PRIMARY KEY (session_id, position)
);

-- A perfect session earns one draw entry. It joins the draw once an email is given.
CREATE TABLE IF NOT EXISTS entries (
  id               serial PRIMARY KEY,
  code             text NOT NULL UNIQUE,
  session_id       uuid NOT NULL UNIQUE REFERENCES sessions(id),
  pack_id          text NOT NULL,
  period           text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  email            text,
  consent_at       timestamptz,
  email_deleted_at timestamptz
);

-- One entry per person (email) per week.
CREATE UNIQUE INDEX IF NOT EXISTS entries_period_email ON entries (period, lower(email)) WHERE email IS NOT NULL;
CREATE INDEX IF NOT EXISTS entries_period ON entries (period);

-- One draw (one prize) per week.
CREATE TABLE IF NOT EXISTS draws (
  period               text PRIMARY KEY,
  winner_entry_id      int REFERENCES entries(id),   -- NULL if there were no entries
  entry_count          int  NOT NULL,
  drawn_at             timestamptz NOT NULL DEFAULT now(),
  drawn_by             text NOT NULL,
  witness              text,
  prize_handed_over_at timestamptz
);

CREATE TABLE IF NOT EXISTS admin_log (
  id      serial PRIMARY KEY,
  at      timestamptz NOT NULL DEFAULT now(),
  ip      text,
  action  text NOT NULL,
  details jsonb
);
