import cron from 'node-cron';
import OpenAI from 'openai';
import { supabaseAdmin } from '../middleware/auth';
import { membrain } from '../services/MembrainClient';
import { sendPushToUser } from '../services/PushService';

import { computeWeeklyRealityScore } from '../services/RealityScoreEngine';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

function getWeekTag(): string {
  const now = new Date();
  const year = now.getFullYear();
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `week.${year}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Nightly report job — runs at 15:00 UTC (9:00 PM IST).
 * For each user with a push subscription:
 *   1. Fetch MemBrain graph hubs for the week
 *   2. Generate a short GPT-4o behavioral insight
 *   3. Send push notification
 */
async function runNightlyReport(): Promise<void> {
  console.log(`[NightlyReport] Starting at ${new Date().toISOString()}`);

  try {
    // Fetch all users who have push subscriptions
    const { data: subscribers, error } = await supabaseAdmin
      .from('push_subscriptions')
      .select('user_id');

    if (error || !subscribers || subscribers.length === 0) {
      console.log('[NightlyReport] No subscribers found — skipping');
      return;
    }

    const weekTag = getWeekTag();
    let successCount = 0;
    let failCount = 0;

    for (const sub of subscribers) {
      try {
        const userId = sub.user_id;
        const containerTag = `container.${userId}`;

        // Fetch graph hubs from MemBrain
        const hubsResult = await membrain.getGraphHubs(10);

        let insightBody: string;

        if (hubsResult.error || !hubsResult.data) {
          // No MemBrain data — send a generic motivational nudge
          insightBody = "Your week's data is still building up. Keep logging your goals — your behavioral report gets sharper every day.";
        } else {
          // Generate AI summary from hubs data
          try {
            const completion = await openai.chat.completions.create({
              model: 'gpt-4o',
              max_tokens: 200,
              messages: [
                {
                  role: 'system',
                  content: 'You write push notification bodies. Be direct, insightful, not preachy. Max 2 sentences.',
                },
                {
                  role: 'user',
                  content: `Based on these behavioral hubs for user ${containerTag} in ${weekTag}: ${JSON.stringify(hubsResult.data)}, write a 2-sentence push notification body that tells the user one key insight about their week. Be direct, not preachy.`,
                },
              ],
            });

            insightBody = completion.choices[0]?.message?.content?.trim()
              ?? "Check in on your goals — your weekly report is ready.";
          } catch (aiErr) {
            console.error(`[NightlyReport] GPT failed for ${userId}:`, (aiErr as Error).message);
            insightBody = "Your weekly behavioral data is ready for review. Open RealityCheck to see your progress.";
          }
        }

        const sent = await sendPushToUser(
          userId,
          '🧠 Your Nightly Report',
          insightBody,
          { data: { tab: 'report', week: weekTag }, tag: 'nightly-report' }
        );

        if (sent) {
          successCount++;
        } else {
          failCount++;
        }
      } catch (userErr) {
        console.error(`[NightlyReport] Error for user ${sub.user_id}:`, (userErr as Error).message);
        failCount++;
      }
    }

    console.log(`[NightlyReport] Sent to ${successCount} users, ${failCount} failed`);
  } catch (err) {
    console.error('[NightlyReport] Job crashed:', (err as Error).message);
    // Never let job crash the server
  }
}

/**
 * Register the nightly cron job.
 * Schedule: '0 15 * * *' = 15:00 UTC = 9:00 PM IST
 */
export function registerNightlyJob(): void {
  cron.schedule('0 15 * * *', () => {
    runNightlyReport();
  }, {
    timezone: 'UTC',
  });

  console.log('📅 Nightly report cron registered (15:00 UTC / 9:00 PM IST)');

  // ── Sunday Reality Score push (14:00 UTC = 7:30 PM IST) ──────────
  cron.schedule('0 14 * * 0', () => {
    runSundayScorePush().catch(err =>
      console.error('[SundayScore] Top-level error:', (err as Error).message)
    );
  }, { timezone: 'UTC' });

  console.log('📊 Sunday Reality Score cron registered (14:00 UTC / 7:30 PM IST)');
}

async function runSundayScorePush(): Promise<void> {
  console.log(`[SundayScore] Computing weekly scores at ${new Date().toISOString()}`);

  const { data: subscribers } = await supabaseAdmin
    .from('push_subscriptions')
    .select('user_id');

  if (!subscribers || subscribers.length === 0) return;

  const weekTag = getWeekTag();
  const uniqueIds = [...new Set(subscribers.map(s => s.user_id))];

  for (const userId of uniqueIds) {
    try {
      const result = await computeWeeklyRealityScore(userId, weekTag);

      // Store in weekly_scores
      await supabaseAdmin.from('weekly_scores').upsert(
        {
          user_id: userId,
          week_tag: weekTag,
          score: result.score,
          grade: result.grade,
          breakdown: result.breakdown,
          insight: result.insight,
          trend: result.trend,
          computed_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,week_tag' }
      );

      // Send push
      await sendPushToUser(
        userId,
        `📊 Reality Score: ${result.score}/100 (Grade ${result.grade})`,
        result.insight,
        {
          tag: 'weekly-score',
          actions: [{ action: 'view-score', title: 'View breakdown' }],
        }
      );
    } catch (err) {
      console.error(`[SundayScore] Error for ${userId}:`, (err as Error).message);
    }
  }

  console.log(`[SundayScore] Done for ${uniqueIds.length} users.`);
}
