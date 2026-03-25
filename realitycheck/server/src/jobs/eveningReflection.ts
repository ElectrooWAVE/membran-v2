import cron from 'node-cron';
import { supabaseAdmin } from '../middleware/auth';
import { sendPushToUser } from '../services/PushService';

export function registerEveningReflection() {
  // '0 16 * * *' UTC = 9:30 PM IST
  cron.schedule('0 16 * * *', async () => {
    console.log('[Cron] Running Daily Evening Reflection Job');
    
    try {
      const { data: pushSubs } = await supabaseAdmin.from('push_subscriptions').select('user_id');
      if (!pushSubs || pushSubs.length === 0) return;
      
      const userIds = [...new Set(pushSubs.map((s: any) => s.user_id))];

      for (const userId of userIds) {
        const dateStr = new Date().toISOString().split('T')[0];

        // 1. Did the user receive a morning checkin today?
        const { data: morning } = await supabaseAdmin
          .from('daily_checkins')
          .select('top_3_goals')
          .eq('user_id', userId)
          .eq('date', dateStr)
          .eq('type', 'morning')
          .single();

        // 2. Ensure they haven't manually reflected yet today
        const { data: evening } = await supabaseAdmin
          .from('daily_checkins')
          .select('id')
          .eq('user_id', userId)
          .eq('date', dateStr)
          .eq('type', 'evening')
          .single();

        if (evening) continue; // Already reflected

        // Decide push text based on morning goals
        let bodyText = "How did your day go? Time to reflect and wrap up the matrix.";
        if (morning && morning.top_3_goals && morning.top_3_goals.length > 0) {
          bodyText = `You planned: ${morning.top_3_goals[0]}. Did you do it?\nReply below.`;
        }

        try {
          await sendPushToUser(userId, "How was your day?", bodyText, { actions: [
            { action: 'yes', title: 'Done' },
            { action: 'partial', title: 'Partial' },
            { action: 'no', title: 'Missed' }
          ], tag: 'evening-reflection', data: { url: '/dashboard' } });
          console.log(`Evening push sent to user ${userId}`);
        } catch (e) {
          console.error(`Evening push failure for user ${userId}`, e);
        }
      }
    } catch (err) {
      console.error('[Cron] Error in evening reflection job:', err);
    }
  });
}
