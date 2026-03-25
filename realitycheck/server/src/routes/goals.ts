import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { membrain } from '../services/MembrainClient';

const router = Router();

// ── Helpers ───────────────────────────────────────────────────────

/** Generate week tag in format "week.YYYY-WXX" from a Date */
function getWeekTag(date: Date = new Date()): string {
  const year = date.getFullYear();
  // ISO week number calculation
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `week.${year}-W${String(weekNo).padStart(2, '0')}`;
}

// ── POST /api/goals ───────────────────────────────────────────────

router.post('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const { content, domain } = req.body as { content?: string; domain?: string };

  if (!content || !domain) {
    res.status(400).json({ data: null, error: 'content and domain are required.' });
    return;
  }

  const weekTag = getWeekTag();

  // Build MemBrain tags as array (API expects string[])
  const tags = [
    `container.${userId}`,
    'type.goal',
    `domain.${domain}`,
    `temporal.${weekTag}`,
    'status.pending',
    'source.user-input',
    'priority.oneoff',
  ];

  // Call MemBrain — graceful degradation if it fails
  let membrainMemoryId: string | null = null;
  const memResult = await membrain.addMemory(content, tags, 'goals');

  if (memResult.error) {
    console.error(`[${new Date().toISOString()}] MemBrain addMemory failed: ${memResult.error}`);
  } else {
    membrainMemoryId = memResult.data;
  }

  // Save to Supabase
  const { data: goal, error: dbError } = await supabaseAdmin
    .from('goals')
    .insert({
      user_id: userId,
      content,
      domain,
      week_tag: weekTag,
      status: 'pending',
      membrain_memory_id: membrainMemoryId,
    })
    .select()
    .single();

  if (dbError) {
    console.error(`[${new Date().toISOString()}] Supabase insert error: ${dbError.message}`);
    res.status(500).json({ data: null, error: 'Failed to save goal.' });
    return;
  }

  res.status(201).json({ data: goal, error: null });
});

// ── GET /api/goals?week=week.YYYY-WXX ────────────────────────────

router.get('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const week = (req.query.week as string | undefined) ?? getWeekTag();

  const { data: goals, error } = await supabaseAdmin
    .from('goals')
    .select('*')
    .eq('user_id', userId)
    .eq('week_tag', week)
    .order('created_at', { ascending: false });

  if (error) {
    console.error(`[${new Date().toISOString()}] Supabase fetch error: ${error.message}`);
    res.status(500).json({ data: null, error: 'Failed to fetch goals.' });
    return;
  }

  res.json({ data: goals, error: null });
});

// ── PATCH /api/goals/:id ──────────────────────────────────────────

router.patch('/:id', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const goalId = req.params.id;
  const { status } = req.body as { status?: string };

  if (!status || !['pending', 'completed', 'missed'].includes(status)) {
    res.status(400).json({ data: null, error: 'status must be pending, completed, or missed.' });
    return;
  }

  const { data: goal, error } = await supabaseAdmin
    .from('goals')
    .update({ status })
    .eq('id', goalId)
    .eq('user_id', userId)
    .select()
    .maybeSingle();

  if (error) {
    console.error(`[${new Date().toISOString()}] Supabase update error: ${error.message}`);
    res.status(500).json({ data: null, error: 'Failed to update goal.' });
    return;
  }

  if (!goal) {
    res.status(404).json({ data: null, error: 'Goal not found.' });
    return;
  }

  res.json({ data: goal, error: null });
});

export default router;
