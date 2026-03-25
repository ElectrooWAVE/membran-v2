import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { membrain } from '../services/MembrainClient';

const router = Router();

// ── POST /api/telemetry ──────────────────────────────────────────
router.post('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const telemetry = req.body;

  if (!telemetry || !telemetry.timestamp) {
    res.status(400).json({ data: null, error: 'Invalid telemetry data' });
    return;
  }

  const today = new Date().toISOString().split('T')[0];

  // 1. Attempt to generate a MemBrain context summary of this telemetry
  const batteryLevel = telemetry.battery?.batteryLevel 
    ? Math.round(telemetry.battery.batteryLevel * 100) + '%' 
    : 'unknown';
  const networkType = telemetry.network?.connectionType || 'unknown';
  const isCharging = telemetry.battery?.isCharging ? 'charging' : 'unplugged';

  const content = `Captured System Telemetry: Battery is ${batteryLevel} (${isCharging}), Network is ${networkType}.`;
  
  const tags = [
    'type.telemetry',
    'source.system-monitor',
    `container.${userId}`,
    `temporal.${today}`,
  ];

  let membrainMemoryId: string | null = null;
  try {
    const memResult = await membrain.addMemory(content, tags, 'telemetry');
    if (!memResult.error) {
      membrainMemoryId = memResult.data;
    }
  } catch {
    // MemBrain ingestion is non-critical
  }

  // 2. Save raw telemetry to Supabase behavioral_events
  try {
    const { error } = await supabaseAdmin
      .from('behavioral_events')
      .insert({
        user_id: userId,
        event_type: 'system-telemetry',
        raw_data: telemetry,
        membrain_memory_id: membrainMemoryId,
      });

    if (error) {
      console.error(`[Telemetry] DB insert error: ${error.message}`);
      // Don't crash — telemetry is best-effort
    }
  } catch (err) {
    console.error(`[Telemetry] DB connection error: ${(err as Error).message}`);
    // Table may not exist yet — degrade gracefully
  }

  res.status(201).json({ data: 'Telemetry saved.', error: null });
});

export default router;
