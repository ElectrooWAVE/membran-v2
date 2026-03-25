import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { chatWithCoach, ChatMessage } from '../agents/ChatCoach';

const router = Router();

// ── POST /api/chat — Send a message to the coach ─────────────────
router.post('/', authMiddleware, async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const { message, history } = req.body as {
    message?: string;
    history?: ChatMessage[];
  };

  if (!message || typeof message !== 'string') {
    res.status(400).json({ data: null, error: 'message is required.' });
    return;
  }

  // Cap history to last 10 messages to prevent context overflow
  const trimmedHistory = Array.isArray(history) ? history.slice(-10) : [];

  const result = await chatWithCoach(userId, message.trim(), trimmedHistory);

  if (result.error && !result.data) {
    res.status(500).json({ data: null, error: result.error });
    return;
  }

  // ── Persist conversation in chat_sessions ──────────────────────
  const fullMessages: ChatMessage[] = [
    ...trimmedHistory,
    { role: 'user', content: message.trim() },
    { role: 'assistant', content: result.data ?? '' },
  ];

  try {
    // Try to find the most recent active session (updated in last 30 min)
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();

    const { data: existing } = await supabaseAdmin
      .from('chat_sessions')
      .select('id, messages')
      .eq('user_id', userId)
      .gte('updated_at', thirtyMinAgo)
      .order('updated_at', { ascending: false })
      .limit(1)
      .single();

    if (existing) {
      // Append to existing session
      const merged = [
        ...(existing.messages as ChatMessage[]),
        { role: 'user', content: message.trim() },
        { role: 'assistant', content: result.data ?? '' },
      ];

      await supabaseAdmin
        .from('chat_sessions')
        .update({ messages: merged, updated_at: new Date().toISOString() })
        .eq('id', existing.id);
    } else {
      // Create new session
      await supabaseAdmin.from('chat_sessions').insert({
        user_id: userId,
        messages: fullMessages,
      });
    }
  } catch (err) {
    console.error('[chat] Failed to persist session:', (err as Error).message);
    // Non-blocking — still return the response
  }

  res.json({ data: result.data, error: result.error });
});

// ── GET /api/chat/history — Last 5 sessions ──────────────────────
router.get('/history', authMiddleware, async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;

  try {
    const { data, error } = await supabaseAdmin
      .from('chat_sessions')
      .select('id, messages, created_at, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(5);

    if (error) {
      console.error('[chat/history] Supabase error:', error.message);
      res.status(500).json({ data: null, error: 'Failed to load history.' });
      return;
    }

    res.json({ data: data ?? [] });
  } catch (err) {
    console.error('[chat/history] Unexpected error:', (err as Error).message);
    res.status(500).json({ data: null, error: 'Failed to load history.' });
  }
});

export default router;
