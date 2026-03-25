import webpush from 'web-push';
import { supabaseAdmin } from '../middleware/auth';

// Configure VAPID
webpush.setVapidDetails(
  process.env.VAPID_EMAIL!,
  process.env.VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!
);

/**
 * Send a push notification to a specific user.
 * Handles expired subscriptions (410), rate limits (429), and errors gracefully.
 */
export async function sendPushToUser(
  userId: string,
  title: string,
  body: string,
  options?: { data?: Record<string, unknown>; tag?: string; actions?: Array<{action: string; title: string}> }
): Promise<boolean> {
  try {
    // Fetch subscription from Supabase
    const { data: row, error } = await supabaseAdmin
      .from('push_subscriptions')
      .select('subscription')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !row?.subscription) {
      console.log(`[Push] No subscription for user ${userId} — skipping`);
      return false;
    }

    const subscription = row.subscription as webpush.PushSubscription;

    const payload = JSON.stringify({
      title,
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: options?.data,
      tag: options?.tag || 'realitycheck',
      actions: options?.actions,
      renotify: true,
    });

    await webpush.sendNotification(subscription, payload);
    return true;
  } catch (err: unknown) {
    const pushErr = err as { statusCode?: number };

    // 410 — subscription expired, remove it
    if (pushErr.statusCode === 410) {
      console.log(`[Push] Subscription expired for ${userId} — removing`);
      await supabaseAdmin
        .from('push_subscriptions')
        .delete()
        .eq('user_id', userId);
      return false;
    }

    // 429 — rate limited, retry once after 1s
    if (pushErr.statusCode === 429) {
      console.warn(`[Push] Rate limited for ${userId} — retrying in 1s`);
      await new Promise((r) => setTimeout(r, 1000));
      try {
        const { data: row } = await supabaseAdmin
          .from('push_subscriptions')
          .select('subscription')
          .eq('user_id', userId)
          .maybeSingle();

        if (row?.subscription) {
          const subscription = row.subscription as webpush.PushSubscription;
          const payload = JSON.stringify({ title, body, icon: '/icon-192.png', badge: '/icon-192.png', data: options?.data, tag: options?.tag || 'realitycheck', actions: options?.actions, renotify: true });
          await webpush.sendNotification(subscription, payload);
          return true;
        }
      } catch {
        console.error(`[Push] Retry failed for ${userId}`);
      }
      return false;
    }

    console.error(`[Push] Failed for ${userId}:`, (err as Error).message);
    return false;
  }
}
