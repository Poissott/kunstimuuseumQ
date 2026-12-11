import { Platform } from 'react-native';
import type { Language } from '@/constants/questions';

/**
 * Quiz server base URL. Set EXPO_PUBLIC_API_URL when starting Expo, e.g. your computer's LAN IP
 * for a physical phone: http://192.168.1.20:8787. Defaults work for emulators/simulators.
 */
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'android' ? 'http://10.0.2.2:8787' : 'http://localhost:8787');

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number
  ) {
    super(code);
  }
}

async function request<T>(path: string, options: { method?: 'GET' | 'POST'; body?: unknown; token?: string } = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(`${API_URL}/api${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data?.error ?? 'server_error', res.status);
    return data as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError('network_error', 0);
  } finally {
    clearTimeout(timeout);
  }
}

/* ── Types (mirror server/src/api.ts) ──────────────────────────────── */

export interface PackResult {
  correct: number;
  total: number;
  period: string;
  /** Date (YYYY-MM-DD) from which the week's draw can happen. */
  drawFrom: string;
  entryCode: string | null;
  claimed: boolean;
  drawClosed: boolean;
}

export interface QuestionPayload {
  position: number;
  total: number;
  remainingMs: number;
  timeLimitS: number;
  question: {
    text: Record<Language, string>;
    image: string | null;
    answers: Record<Language, string[]>;
  };
}

export interface StartResponse {
  sessionId: string;
  sessionToken: string;
  total: number;
  timeLimitS: number;
  pack: { id: string; title: Record<Language, string> };
}

export type QuestionResponse = ({ finished: false } & QuestionPayload) | { finished: true; result: PackResult };

export interface AnswerResponse {
  correct: boolean;
  outcome: 'correct' | 'wrong' | 'timeout' | 'left_app';
  finished: boolean;
  result: PackResult | null;
}

export type SessionStatus = { finished: false; total: number } | { finished: true; result: PackResult };

export interface DevLinks {
  period: string;
  packs: { id: string; title: Record<Language, string>; link: string; token: string }[];
}

/* ── Calls ─────────────────────────────────────────────────────────── */

export const startSession = (packId: string, qrToken: string, installId: string) =>
  request<StartResponse>('/sessions', { method: 'POST', body: { packId, qrToken, installId } });

export const getSession = (sessionId: string, token: string) => request<SessionStatus>(`/sessions/${sessionId}`, { token });

export const getQuestion = (sessionId: string, token: string) =>
  request<QuestionResponse>(`/sessions/${sessionId}/question`, { method: 'POST', token });

export const submitAnswer = (
  sessionId: string,
  token: string,
  position: number,
  choice: number | null,
  reason?: 'timeout' | 'left_app'
) => request<AnswerResponse>(`/sessions/${sessionId}/answer`, { method: 'POST', token, body: { position, choice, reason } });

export const claimEntry = (sessionId: string, token: string, email: string, consent: boolean) =>
  request<{ ok: true; result: PackResult }>(`/sessions/${sessionId}/claim`, { method: 'POST', token, body: { email, consent } });

export const getDevLinks = () => request<DevLinks>('/dev/links');
