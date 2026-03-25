import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { membrain } from '../services/MembrainClient';

const router = Router();

interface AppUsageStat {
  package: string;
  foregroundTimeMs: number;
  appName?: string;
}

// ── POST /api/screen-time ─────────────────────────────────────────
router.post('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const { stats } = req.body as { stats?: AppUsageStat[] };

  if (!stats || !Array.isArray(stats) || stats.length === 0) {
    res.status(400).json({ data: null, error: 'stats array is required and must not be empty.' });
    return;
  }

  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

  // Store each app usage stat as a MemBrain memory + Supabase behavioral_event
  let membrainSuccessCount = 0;
  let membrainFailCount = 0;
  const supabaseRows: {
    user_id: string;
    event_type: string;
    data: Record<string, unknown>;
    membrain_memory_id: string | null;
    created_at: string;
  }[] = [];

  for (const stat of stats) {
    const minutes = Math.round(stat.foregroundTimeMs / 60000);
    const content = `${stat.appName ?? stat.package} foreground usage: ${minutes} minutes`;

    const tags = [
      'type.screen-time',
      'source.screen-time',
      `container.${userId}`,
      `temporal.${today}`,
    ];

    // Call MemBrain — graceful degradation
    let membrainMemoryId: string | null = null;
    const memResult = await membrain.addMemory(content, tags, 'screen-time');

    if (memResult.error) {
      membrainFailCount++;
    } else {
      membrainMemoryId = memResult.data;
      membrainSuccessCount++;
    }

    supabaseRows.push({
      user_id: userId,
      event_type: 'screen-time',
      data: {
        package: stat.package,
        appName: stat.appName ?? null,
        foregroundTimeMs: stat.foregroundTimeMs,
        minutes,
      },
      membrain_memory_id: membrainMemoryId,
      created_at: new Date().toISOString(),
    });
  }

  // Batch insert to Supabase behavioral_events
  const { error: dbError } = await supabaseAdmin
    .from('behavioral_events')
    .insert(supabaseRows);

  if (dbError) {
    console.error(`[${new Date().toISOString()}] Supabase behavioral_events insert error: ${dbError.message}`);
    res.status(500).json({ data: null, error: 'Failed to save screen time data.' });
    return;
  }

  res.status(201).json({
    data: {
      totalEvents: stats.length,
      membrainSynced: membrainSuccessCount,
      membrainFailed: membrainFailCount,
    },
    error: null,
  });
});

export default router;
