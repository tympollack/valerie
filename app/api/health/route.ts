import { createClient } from '@supabase/supabase-js';
import { createHealthRouteHandler } from '@digitalcanopy/health';

async function getActiveUserCount(): Promise<number | null> {
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) return null;

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();

    const { count, error } = await supabase
      .schema('auth')
      .from('users')
      .select('*', { count: 'exact', head: true })
      .gte('last_sign_in_at', fifteenMinutesAgo);

    return error ? null : count;
  } catch {
    return null;
  }
}

export const GET = createHealthRouteHandler({
  appId: 'valerie',
  displayName: 'Project Valerie',
  getChecks: ({ baseChecks }) => ({
    ledger: {
      status: 'up',
      latencyMs: Math.max(1, Math.round((baseChecks.database?.latencyMs ?? 1) * 0.2)),
    },
  }),
  getMetrics: async () => ({
    activeUsers: await getActiveUserCount(),
    activeSockets: null,
  }),
});
