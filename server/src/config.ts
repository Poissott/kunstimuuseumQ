function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name} (see server/README.md)`);
  return value;
}

function secret(name: string): string {
  const value = required(name);
  if (value.length < 32) throw new Error(`${name} must be at least 32 characters`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 8787),
  databaseUrl: required('DATABASE_URL'),
  isProduction: process.env.NODE_ENV === 'production',

  /** Signs the weekly QR tokens. Changing it invalidates all printed codes. */
  qrSecret: secret('QR_SECRET'),
  /** Signs draw entry codes and admin CSRF tokens. */
  entrySecret: secret('ENTRY_SECRET'),

  adminUser: required('ADMIN_USER'),
  adminPassword: required('ADMIN_PASSWORD'),

  /** Draw periods are ISO weeks (Monday–Sunday) in this time zone. */
  timeZone: process.env.TIME_ZONE ?? 'Europe/Tallinn',

  /** Seconds a player has per question, and extra seconds tolerated for network delay. */
  questionTimeLimitS: 20,
  networkGraceS: 3,

  /** Deep-link scheme of the app (app.json "scheme"). */
  appScheme: 'kunstimuuseumqr',
};
