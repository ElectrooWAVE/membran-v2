import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { sendPushToUser } from '../services/PushService';

const router = Router();

// ── POST /api/push/subscribe ──────────────────────────────────────
router.post('/subscribe', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const { subscription } = req.body;

  if (!subscription || !subscription.endpoint || !subscription.keys) {
    res.status(400).json({ data: null, error: 'Invalid push subscription object' });
    return;
  }

  // Upsert — ON CONFLICT user_id DO UPDATE
  const { error } = await supabaseAdmin
    .from('push_subscriptions')
    .upsert(
      { user_id: userId, subscription },
      { onConflict: 'user_id' }
    );

  if (error) {
    console.error(`[Push] Subscribe error: ${error.message}`);
    res.status(500).json({ data: null, error: 'Failed to save subscription' });
    return;
  }

  res.json({ data: { success: true }, error: null });
});

// ── DELETE /api/push/unsubscribe ──────────────────────────────────
router.delete('/unsubscribe', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;

  const { error } = await supabaseAdmin
    .from('push_subscriptions')
    .delete()
    .eq('user_id', userId);

  if (error) {
    console.error(`[Push] Unsubscribe error: ${error.message}`);
    res.status(500).json({ data: null, error: 'Failed to remove subscription' });
    return;
  }

  res.json({ data: { success: true }, error: null });
});

// ── POST /api/push/test (development) ─────────────────────────────
router.post('/test', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;

  const sent = await sendPushToUser(
    userId,
    '🧪 Test Notification',
    'If you see this, push notifications are working! Your nightly report will arrive at 9 PM IST.',
    { data: { tab: 'report', test: true }, tag: 'test-push' }
  );

  if (sent) {
    res.json({ data: { success: true }, error: null });
  } else {
    res.status(404).json({ data: null, error: 'No push subscription found. Subscribe first.' });
  }
});

export default router;
