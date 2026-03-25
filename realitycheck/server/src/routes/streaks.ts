import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { computeStreakForDomain } from '../services/StreakEngine';

const router = Router();
const DOMAINS = ['fitness', 'study', 'work', 'sleep', 'nutrition', 'social'];

// ── GET /api/streaks — all streaks for the user ───────────────────
router.get('/', authMiddleware, async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;

  try {
    const { data, error } = await supabaseAdmin
      .from('streaks')
      .select('*')
      .eq('user_id', userId)
      .order('domain');

    if (error) {
      res.status(500).json({ data: null, error: error.message });
      return;
    }

    res.json({ data: data ?? [] });
  } catch (err) {
    res.status(500).json({ data: null, error: 'Failed to fetch streaks.' });
  }
});

// ── GET /api/streaks/:domain — single domain streak ───────────────
router.get('/:domain', authMiddleware, async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const domain = req.params.domain as string;

  if (!DOMAINS.includes(domain)) {
    res.status(400).json({ data: null, error: `Invalid domain: ${domain}` });
    return;
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('streaks')
      .select('*')
      .eq('user_id', userId)
      .eq('domain', domain)
      .single();

    if (error && error.code !== 'PGRST116') {
      res.status(500).json({ data: null, error: error.message });
      return;
    }

    res.json({ data: data ?? { domain, current_streak: 0, longest_streak: 0, evidence_memory_ids: [] } });
  } catch (err) {
    res.status(500).json({ data: null, error: 'Failed to fetch streak.' });
  }
});

// ── POST /api/streaks/refresh — force recompute (rate limit: 3/day)
router.post('/refresh', authMiddleware, async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;

  // Simple rate limit: check how many refreshes today
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const { count } = await supabaseAdmin
    .from('streaks')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('updated_at', todayStart.toISOString());

  // Each refresh updates N domains; limit to 3 full refreshes = 3 * 6 = 18 upserts
  if ((count ?? 0) > 18) {
    res.status(429).json({ data: null, error: 'Refresh limit reached (3/day). Try again tomorrow.' });
    return;
  }

  try {
    const results: Record<string, any> = {};

    for (const domain of DOMAINS) {
      const result = await computeStreakForDomain(userId, domain);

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

      results[domain] = result;
    }

    res.json({ data: results });
  } catch (err) {
    console.error('[streaks/refresh]', (err as Error).message);
    res.status(500).json({ data: null, error: 'Refresh failed.' });
  }
});

export default router;
