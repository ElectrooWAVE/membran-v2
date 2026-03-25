import cron from 'node-cron';
import { default as OpenAI } from 'openai';
import { supabaseAdmin } from '../middleware/auth';
import { sendPushToUser } from '../services/PushService';
import { membrain } from '../services/MembrainClient';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export function registerMorningCheckin() {
  // '30 1 * * *' UTC = 7:00 AM IST
  cron.schedule('30 1 * * *', async () => {
    console.log('[Cron] Running Daily Morning Check-in Job');
    
    try {
      // 1. Get all users who have active Push subscriptions
      const { data: pushSubs } = await supabaseAdmin.from('push_subscriptions').select('user_id');
      if (!pushSubs || pushSubs.length === 0) return;
      
      const userIds = [...new Set(pushSubs.map((s: any) => s.user_id))];

      for (const userId of userIds) {
        // Find their goals for current week tag
        const { data: activeGoals, error: goalErr } = await supabaseAdmin
          .from('goals')
          .select('id, content, domain, status')
          .eq('user_id', userId)
          .eq('status', 'pending');

        if (goalErr || !activeGoals || activeGoals.length === 0) continue;

        const dateStr = new Date().toISOString().split('T')[0];

        // Ensure we haven't already generated morning checkin for today
        const { data: checkinExists } = await supabaseAdmin
          .from('daily_checkins')
          .select('id')
          .eq('user_id', userId)
          .eq('date', dateStr)
          .eq('type', 'morning')
          .single();

        if (checkinExists) continue; // Skip to next user

        const goalList = activeGoals.map((g: any) => `- [${g.domain}] ${g.content}`).join('\n');
        
        let top3 = [];
        try {
          const response = await openai.chat.completions.create({
            model: 'gpt-4o',
            messages: [
              {
                role: 'system',
                content: `From these goals:\n${goalList}\n\nPick the 3 most impactful ones for today based on domain priority (fitness > study > work > social). Return ONLY a JSON array of 3 string summaries, no explanation, no markdown ticks. Example: ["Gym 5x5", "Finish Chapter 4", "Deploy feature X"]`,
              }
            ],
            max_tokens: 150,
          });
          
          let content = response.choices[0]?.message?.content || '[]';
          // Sanitize if GPT included markdown formatting by accident
          content = content.replace(/```json/g, '').replace(/```/g, '').trim();
          top3 = JSON.parse(content);
        } catch (e) {
          console.error("GPT failed, picking blindly", e);
          // Fallback to top 3 by date
          top3 = activeGoals.slice(0, 3).map((g: any) => g.content);
        }

        // Store as Membrain node
        let memoryId: string | null = null;
        try {
          const nodeRes = await membrain.addMemory(
            `Morning intent [${dateStr}]: ${top3.join(', ')}`,
            ['source.user-input', `temporal.${dateStr}`],
            'intent'
          );
          if (nodeRes.data) {
            memoryId = nodeRes.data;
          }
        } catch (memError) {
          console.error("Membrain memory creation failed", memError);
        }

        // Save checkin to DB
        await supabaseAdmin.from('daily_checkins').insert({
          user_id: userId,
          date: dateStr,
          type: 'morning',
          top_3_goals: top3,
          membrain_memory_id: memoryId
        });

        // Send push
        const payload = {
          title: "Your day, planned.",
          body: `Today:\n1. ${top3[0] || ''}\n2. ${top3[1] || ''}\n3. ${top3[2] || ''}\nTap to confirm.`,
          icon: '/favicon.ico',
          data: { url: '/' }
        };

        try {
          await sendPushToUser(userId, payload.title, payload.body, { data: payload.data, tag: 'morning-checkin' });
        } catch (e) {
          console.error(`Push failure for user ${userId}`, e);
        }
      }
    } catch (err) {
      console.error('[Cron] Error in morning check-in job:', err);
    }
  });
}
