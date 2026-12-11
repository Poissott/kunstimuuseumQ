import * as Crypto from 'expo-crypto';
import { getItem, removeItem, setItem } from '@/lib/storage';

const KEY = 'install_id';
let cached: string | null = null;

/** Random ID for this app install, kept in secure storage. The server allows each pack once per ID. */
export async function getInstallId(): Promise<string> {
  if (cached) return cached;
  let id = await getItem(KEY);
  if (!id) {
    id = Crypto.randomUUID();
    await setItem(KEY, id);
  }
  cached = id;
  return id;
}

/** Development helper: makes this device look like a new install to the server. */
export async function resetInstallId(): Promise<void> {
  cached = null;
  await removeItem(KEY);
}
