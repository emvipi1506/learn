// d:\App\english\src\lib\supabase.ts
// TypeScript / supabase.ts / Browser & Vitest / Lazy Singleton Supabase Client

import type { SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let clientInstance: SupabaseClient | null = null;
let clientPromise: Promise<SupabaseClient | null> | null = null;

export function getSupabaseClient(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured) return Promise.resolve(null);
  if (clientInstance) return Promise.resolve(clientInstance);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => {
        clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        return clientInstance;
      })
      .catch((err) => {
        clientPromise = null;
        throw err;
      });
  }
  return clientPromise;
}

/**
 * Trích xuất thông báo lỗi dễ đọc từ cả Error tiêu chuẩn lẫn PostgrestError
 * (plain object `{ code, message, details, hint }` của Supabase).
 */
export function extractSupabaseErrorMessage(err: unknown): string {
  if (!err) return '';
  if (typeof err === 'string') return err.trim();
  if (typeof err === 'object') {
    const obj = err as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
    const code = typeof obj.code === 'string' && obj.code.trim() ? obj.code.trim() : '';
    const message = typeof obj.message === 'string' && obj.message.trim() ? obj.message.trim() : '';
    const details = typeof obj.details === 'string' && obj.details.trim() ? obj.details.trim() : '';
    const hint = typeof obj.hint === 'string' && obj.hint.trim() ? obj.hint.trim() : '';

    const parts: string[] = [];
    if (message) parts.push(message);
    if (details && details !== message) parts.push(details);
    if (hint && hint !== message && hint !== details) parts.push(hint);

    const joined = parts.join(' — ');
    if (code && joined) return `[${code}] ${joined}`;
    if (joined) return joined;
    if (code) return `[${code}]`;
  }
  return '';
}
