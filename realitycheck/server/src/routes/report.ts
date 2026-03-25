import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { generateRealityReport } from '../agents/BehavioralAnalyst';

const router = Router();

// ── GET /api/report?week=week.YYYY-WXX ────────────────────────────
router.get('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const weekTag = req.query.week as string;

  if (!weekTag || !weekTag.startsWith('week.')) {
    res.json({ report: null, cached: false, error: 'week query param required (e.g. week.2026-W13)' });
    return;
  }

  try {
    // Check for cached report first
    try {
      const { data: existing, error: fetchErr } = await supabaseAdmin
        .from('reports')
        .select('content')
        .eq('user_id', userId)
        .eq('week_tag', weekTag)
        .maybeSingle();

      if (!fetchErr && existing?.content) {
        res.json({ report: existing.content, cached: true, error: null });
        return;
      }
    } catch {
      // Table may not exist yet — continue to generate
    }

    // Generate fresh report
    const result = await generateRealityReport(userId, weekTag);

    if (result.error || !result.data) {
      res.json({ report: null, cached: false, error: result.error ?? 'Failed to generate report.' });
      return;
    }

    // Cache in Supabase
    try {
      await supabaseAdmin
        .from('reports')
        .upsert(
          {
            user_id: userId,
            week_tag: weekTag,
            content: result.data,
          },
          { onConflict: 'user_id,week_tag' }
        );
    } catch {
      // Caching is non-critical
    }

    res.json({ report: result.data, cached: false, error: null });
  } catch (err) {
    console.error(`[Report] Error: ${(err as Error).message}`);
    res.json({ report: null, cached: false, error: 'Something went wrong generating the report.' });
  }
});

// ── DELETE /api/report?week=week.YYYY-WXX — clear cache ──────────
router.delete('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const weekTag = req.query.week as string;

  if (!weekTag) {
    res.json({ success: false, error: 'week query param required' });
    return;
  }

  try {
    await supabaseAdmin
      .from('reports')
      .delete()
      .eq('user_id', userId)
      .eq('week_tag', weekTag);
  } catch {
    // Table may not exist
  }

  res.json({ success: true, error: null });
});

export default router;
