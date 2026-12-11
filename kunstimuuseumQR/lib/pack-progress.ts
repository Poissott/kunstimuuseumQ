import { getItem, removeItem, setItem } from '@/lib/storage';

/**
 * Local memory of a pack's session, so re-scanning the pack shows its result again.
 * The server is the real authority (one play per install, scores, entries);
 * this is only for the app to find its way back to the session.
 */
export interface PackSession {
  sessionId: string;
  sessionToken: string;
}

const keyFor = (packId: string) => `pack_session_${packId}`;

export async function getPackSession(packId: string): Promise<PackSession | null> {
  const raw = await getItem(keyFor(packId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PackSession;
  } catch {
    return null;
  }
}

export async function savePackSession(packId: string, session: PackSession): Promise<void> {
  await setItem(keyFor(packId), JSON.stringify(session));
}

/** Development helper: forgets local sessions (the server still remembers the install ID). */
export async function forgetPackSessions(packIds: string[]): Promise<void> {
  await Promise.all(packIds.map((id) => removeItem(keyFor(id))));
}
