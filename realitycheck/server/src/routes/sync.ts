import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { membrain } from '../services/MembrainClient';

const router = Router();

interface SyncItem {
  type: 'goal' | 'screen-time' | 'event';
  payload: Record<string, unknown>;
}

// ── POST /api/sync ────────────────────────────────────────────────
router.post('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const { items } = req.body as { items?: SyncItem[] };

  if (!items || !Array.isArray(items) || items.length === 0) {
    res.status(400).json({ data: null, error: 'items array is required.' });
    return;
  }

  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      switch (item.type) {
        case 'goal': {
          const { content, domain } = item.payload as { content?: string; domain?: string };
          if (!content || !domain) { failed++; break; }

          const tags = [
            `container.${userId}`,
            'type.goal',
            `domain.${domain}`,
            'status.pending',
            'source.offline-sync',
          ];

          let membrainMemoryId: string | null = null;
          const memResult = await membrain.addMemory(content, tags, 'goals');
          if (!memResult.error) membrainMemoryId = memResult.data;

          const { error } = await supabaseAdmin
            .from('goals')
            .insert({
              user_id: userId,
              content,
              domain,
              week_tag: item.payload.week_tag ?? null,
              status: 'pending',
              membrain_memory_id: membrainMemoryId,
            });

          if (error) { failed++; } else { synced++; }
          break;
        }

        case 'screen-time': {
          const { stats } = item.payload as { stats?: { package: string; foregroundTimeMs: number; appName?: string }[] };
          if (!stats || !Array.isArray(stats)) { failed++; break; }

          const today = new Date().toISOString().split('T')[0];
          const rows = [];

          for (const stat of stats) {
            const minutes = Math.round(stat.foregroundTimeMs / 60000);
            const content = `${stat.appName ?? stat.package} foreground usage: ${minutes} minutes`;
            const tags = ['type.screen-time', 'source.offline-sync', `container.${userId}`, `temporal.${today}`];

            let membrainMemoryId: string | null = null;
            const memResult = await membrain.addMemory(content, tags, 'screen-time');
            if (!memResult.error) membrainMemoryId = memResult.data;

            rows.push({
              user_id: userId,
              event_type: 'screen-time',
              raw_data: { package: stat.package, appName: stat.appName ?? null, foregroundTimeMs: stat.foregroundTimeMs, minutes },
              membrain_memory_id: membrainMemoryId,
            });
          }

          const { error } = await supabaseAdmin.from('behavioral_events').insert(rows);
          if (error) { failed++; } else { synced++; }
          break;
        }

        case 'event': {
          const { event_type, data } = item.payload as { event_type?: string; data?: unknown };
          if (!event_type) { failed++; break; }

          const { error } = await supabaseAdmin
            .from('behavioral_events')
            .insert({
              user_id: userId,
              event_type,
              raw_data: data ?? {},
            });

          if (error) { failed++; } else { synced++; }
          break;
        }

        default:
          failed++;
      }
    } catch (err) {
      console.error(`[Sync] Failed to process item: ${(err as Error).message}`);
      failed++;
    }
  }

  res.json({ data: { synced, failed }, error: null });
});

export default router;
