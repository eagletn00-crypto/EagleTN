export interface CrashLogClient {
  from: (table: string) => {
    insert: (values: Record<string, unknown>) => PromiseLike<unknown> | unknown;
  };
}

export function installCrashGuard(supabase: CrashLogClient, appName: string): void {
  if (typeof window === 'undefined') return;
  let sending = false;
  const send = (err: unknown): void => {
    if (sending) return;
    sending = true;
    try {
      const res = supabase.from('app_error_logs').insert({
        app: appName,
        message: String(err ?? 'Unknown runtime error').slice(0, 500),
      });
      if (res && typeof (res as Promise<unknown>).then === 'function') {
        void (res as Promise<unknown>).then(
          () => { sending = false; },
          () => { sending = false; }
        );
      } else {
        sending = false;
      }
    } catch {
      sending = false;
    }
  };
  window.addEventListener('error', (e) => send(e.message || e.error));
  window.addEventListener('unhandledrejection', (e) => send(e.reason));
}
