"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { RealtimeChannel } from "@supabase/supabase-js";
export function browserDb() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}

export function subscribeWithSession(
  db: ReturnType<typeof browserDb>,
  channel: RealtimeChannel,
) {
  let cancelled = false;
  async function connect() {
    const { data, error } = await db.auth.getSession();
    if (error || !data.session || cancelled) return;
    // Join with the user's token so PostgreSQL Changes can evaluate their RLS.
    await db.realtime.setAuth(data.session.access_token);
    if (!cancelled) channel.subscribe();
  }
  void connect().catch(() => {
    if (!cancelled) console.warn("No se pudo conectar la actualización en tiempo real.");
  });
  return () => {
    cancelled = true;
    void db.removeChannel(channel);
  };
}
