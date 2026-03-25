import cron from 'node-cron';
import { supabaseAdmin } from '../middleware/auth';
import { computeStreakForDomain } from '../services/StreakEngine';
import { sendPushToUser } from '../services/PushService';

const DOMAINS = ['fitness', 'study', 'work', 'sleep', 'nutrition', 'social'];

async function runStreakUpdate() {
  console.log('[StreakUpdater] Starting nightly streak computation...');

  // Get all users who have at least one goal
  const { data: users, error } = await supabaseAdmin
    .from('goals')
    .select('user_id')
    .limit(500);

  if (error || !users) {
    console.error('[StreakUpdater] Failed to fetch users:', error?.message);
    return;
  }

  // Deduplicate user IDs
  const uniqueUserIds = [...new Set(users.map(u => u.user_id))];
  console.log(`[StreakUpdater] Processing ${uniqueUserIds.length} users...`);

  for (const userId of uniqueUserIds) {
    // Get domains this user has goals in
    const { data: userGoals } = await supabaseAdmin
      .from('goals')
      .select('domain')
      .eq('user_id', userId);

    const activeDomains = [...new Set((userGoals ?? []).map(g => g.domain))].filter(d =>
      DOMAINS.includes(d)
    );

    for (const domain of activeDomains) {
      try {
        // Get previous streak for comparison
        const { data: prev } = await supabaseAdmin
          .from('streaks')
          .select('current_streak')
          .eq('user_id', userId)
          .eq('domain', domain)
          .single();

        const previousStreak = prev?.current_streak ?? 0;

        const result = await computeStreakForDomain(userId, domain);

        // Upsert into streaks table
        await supabaseAdmin.from('streaks').upsert(
          {
            user_id: userId,
            domain,
            current_streak: result.currentStreak,
            longest_streak: result.longestStreak,
            last_verified_date: result.todayVerified
              ? new Date().toISOString().split('T')[0]
              : null,
            evidence_memory_ids: result.evidenceMemoryIds,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,domain' }
        );

        // Push notification: 7-day milestone
        if (result.currentStreak > 0 && result.currentStreak % 7 === 0) {
          await sendPushToUser(
            userId,
            `🔥 ${result.currentStreak}-day ${domain} streak!`,
            'Your behavioral graph proves it. Keep going.',
            { tag: `streak-${domain}` }
          );
        }

        // Push notification: streak broken
        if (result.currentStreak === 0 && previousStreak > 0) {
          await sendPushToUser(
            userId,
            `💔 Your ${domain} streak ended`,
            `Was ${previousStreak} days. Ask your coach why.`,
            { tag: `streak-break-${domain}` }
          );
        }
      } catch (err) {
        console.error(`[StreakUpdater] Error for user=${userId} domain=${domain}:`, (err as Error).message);
        // One failure never stops others
      }
    }
  }

  console.log('[StreakUpdater] Nightly streak computation complete.');
}

// Midnight IST = 18:30 UTC
export function registerStreakUpdater() {
  cron.schedule('30 18 * * *', () => {
    runStreakUpdate().catch(err =>
      console.error('[StreakUpdater] Top-level error:', (err as Error).message)
    );
  });
  console.log('⚡ Streak updater cron scheduled (18:30 UTC / midnight IST)');
}
