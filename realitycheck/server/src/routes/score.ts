import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { computeWeeklyRealityScore } from '../services/RealityScoreEngine';

const router = Router();

function getCurrentWeekTag(): string {
  const now = new Date();
  const year = now.getFullYear();
  const d = new Date(Date.UTC(year, now.getMonth(), now.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `week.${year}-W${String(weekNo).padStart(2, '0')}`;
}

// ── GET /api/score?week=week.YYYY-WXX ──────────────────────────────
router.get('/', authMiddleware, async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const weekTag = (req.query.week as string) || getCurrentWeekTag();

  try {
    // Check cache: is there a recent score (<24h)?
    const twentyFourAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: cached } = await supabaseAdmin
      .from('weekly_scores')
      .select('*')
      .eq('user_id', userId)
      .eq('week_tag', weekTag)
      .gte('computed_at', twentyFourAgo)
      .single();

    let current = cached;

    if (!current) {
      // Compute fresh
      const result = await computeWeeklyRealityScore(userId, weekTag);

      // Store
      const row = {
        user_id: userId,
        week_tag: weekTag,
        score: result.score,
        grade: result.grade,
        breakdown: result.breakdown,
        insight: result.insight,
        trend: result.trend,
        computed_at: new Date().toISOString(),
      };

      await supabaseAdmin
        .from('weekly_scores')
        .upsert(row, { onConflict: 'user_id,week_tag' });

      current = row;
    }

    // Fetch last 4 weeks for mini trend
    const { data: trendData } = await supabaseAdmin
      .from('weekly_scores')
      .select('week_tag, score')
      .eq('user_id', userId)
      .order('week_tag', { ascending: false })
      .limit(4);

    res.json({
      data: {
        ...current,
        last_4_weeks: (trendData ?? []).reverse(),
      },
    });
  } catch (err) {
    console.error('[score] Error:', (err as Error).message);
    res.status(500).json({ data: null, error: 'Failed to compute score.' });
  }
});

// ── GET /api/score/history?weeks=12 ──────────────────────────────
router.get('/history', authMiddleware, async (req: Request, res: Response) => {
  const userId = (req as any).userId as string;
  const weeks = Math.min(parseInt(req.query.weeks as string) || 12, 52);

  try {
    const { data, error } = await supabaseAdmin
      .from('weekly_scores')
      .select('week_tag, score, grade, trend, insight, computed_at')
      .eq('user_id', userId)
      .order('week_tag', { ascending: false })
      .limit(weeks);

    if (error) {
      res.status(500).json({ data: null, error: error.message });
      return;
    }

    res.json({ data: (data ?? []).reverse() });
  } catch (err) {
    res.status(500).json({ data: null, error: 'Failed to fetch history.' });
  }
});

export default router;
