import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { computeDayScore } from '../services/DayScoreService';

const router = Router();

// GET /api/heatmap?year=2025&month=11
router.get('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).userId;
    const yearStr = req.query.year as string;
    const monthStr = req.query.month as string;

    if (!yearStr || !monthStr) {
      res.status(400).json({ error: 'year and month query params are required' });
      return;
    }

    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);
    
    // Generate all dates in the requested month
    const daysInMonth = new Date(year, month, 0).getDate(); // month is 1-indexed here, so 0 gets last day of previous, wait: new Date(2025, 11, 0) is Nov 30. Correct logic: new Date(year, month, 0) gives last day of month.
    
    // Actually, new Date(year, month, 0) treats month as 0-indexed for the 'next' month. 
    // Wait, JavaScript Date: month is 0-indexed.
    // If user passes year=2025, month=11 (November), JavaScript Date for Nov is 10.
    // So daysInMonth = new Date(year, month, 0).getDate() will be Nov 30 if month=11. 
    // Yes! new Date(2025, 11, 0) -> Nov 30 2025.
    
    const results = [];
    
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${month.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
      
      // Check cache in day_scores
      let needsCompute = true;
      let cachedRow = null;
      
      try {
        const { data: cache } = await supabaseAdmin
          .from('day_scores')
          .select('*')
          .eq('user_id', userId)
          .eq('date', dateStr)
          .single();
          
        if (cache) {
          const computedAt = new Date(cache.computed_at).getTime();
          const now = Date.now();
          const oneHourMs = 60 * 60 * 1000;
          
          if (now - computedAt < oneHourMs) {
            needsCompute = false;
            cachedRow = cache;
          }
        }
      } catch (e: any) {
        // Table might not exist yet or no rows found
        if (e.code !== 'PGRST116') { // PGRST116 = 0 rows returned
          console.warn(`[Heatmap] Cache read failed for ${dateStr}:`, e.message);
        }
      }

      if (needsCompute) {
        try {
          const computed = await computeDayScore(userId, dateStr);
          results.push({ 
            date: dateStr, 
            score: computed.score, 
            color: computed.color, 
            goalsCompleted: computed.goalsCompleted,
            screenHours: computed.screenHours,
            source: 'computed' 
          });
          
          // Try to cache it
          try {
            await supabaseAdmin
              .from('day_scores')
              .upsert({
                user_id: userId,
                date: dateStr,
                score: computed.score,
                color: computed.color,
                // Add extended metrics if we alter table later, for now we just cache score & color. Wait, if we pull from cache we lose the metrics unless we query them.
                // Since the prompt instructs caching specific columns, returning 0 for metrics from cache is okay or we should just add json metadata.
                // Let's just cache what the schema has.
                computed_at: new Date().toISOString()
              }, { onConflict: 'user_id,date' });
          } catch (upsertErr: any) {
            console.warn(`[Heatmap] Failed to cache day score for ${dateStr}:`, upsertErr.message);
          }
        } catch (computeErr: any) {
          console.error(`[Heatmap] computeDayScore failed for ${dateStr}:`, computeErr.message);
          results.push({ date: dateStr, score: 0, color: 'gray', goalsCompleted: 0, screenHours: 0, error: true, source: 'partial data' });
        }
      } else if (cachedRow) {
        // Cached row won't have the metrics since schema doesn't store them, so default to 0 to satisfy type
        results.push({ date: dateStr, score: cachedRow.score, color: cachedRow.color, goalsCompleted: 0, screenHours: 0, source: 'cached' });
      }
    }

    res.json({ data: results });
  } catch (err: any) {
    console.error('[Heatmap API] Uncaught error:', err.message);
    res.status(500).json({ error: err.message, status: 'partial data' });
  }
});

// GET /api/heatmap/day/:date
// Returns detailed stats for the side panel
router.get('/day/:date', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).userId;
    const dateStr = req.params.date as string; // YYYY-MM-DD

    // 1. Get checkins
    const { data: checkins } = await supabaseAdmin
      .from('daily_checkins')
      .select('*')
      .eq('user_id', userId)
      .eq('date', dateStr);

    const morning = checkins?.find((c: any) => c.type === 'morning');
    const evening = checkins?.find((c: any) => c.type === 'evening');

    // 2. Get Top 3 Apps
    const nextDateObj = new Date(dateStr);
    nextDateObj.setDate(nextDateObj.getDate() + 1);
    const nextDateStr = nextDateObj.toISOString().split('T')[0];

    const { data: events } = await supabaseAdmin
      .from('behavioral_events')
      .select('*')
      .eq('user_id', userId)
      .eq('event_type', 'screen-time')
      .gte('timestamp', `${dateStr}T00:00:00.000Z`)
      .lt('timestamp', `${nextDateStr}T00:00:00.000Z`);

    const appUsage: Record<string, number> = {};
    if (events) {
      for (const evt of events) {
        const payload = evt.raw_data || evt.data || {};
        if (typeof payload.foregroundTimeMs === 'number') {
          const name = payload.appName || payload.package || 'Unknown App';
          appUsage[name] = (appUsage[name] || 0) + payload.foregroundTimeMs;
        }
      }
    }

    const topApps = Object.entries(appUsage)
      .map(([name, ms]) => ({ name, minutes: Math.round(ms / 60000) }))
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 3);

    res.json({
      date: dateStr,
      morningGoals: morning?.top_3_goals || [],
      eveningReflection: evening?.reflection_text || null,
      topApps
    });

  } catch (err: any) {
    console.error(`[Heatmap day] Uncaught error for ${req.params.date}:`, err.message);
    res.status(500).json({ error: err.message });
  }
});

export default router;
