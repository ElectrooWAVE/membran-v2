import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { generateSimulation, SimulationScenario } from '../agents/SimulationAgent';
import { membrain } from '../services/MembrainClient';

const router = Router();

// In-memory fallback cache for when Supabase tables don't exist yet
const simCache = new Map<string, { scenarios: SimulationScenario[]; committed: boolean }>();

function cacheKey(userId: string, weekTag: string) {
  return `${userId}::${weekTag}`;
}

// ── GET /api/simulation?week=... ──────────────────────────────────
router.get('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const weekTag = req.query.week as string;

  if (!weekTag) {
    res.json({ data: null, cached: false, error: 'week query param required' });
    return;
  }

  // 1. Check Supabase cache
  try {
    const { data: cached, error: cacheErr } = await supabaseAdmin
      .from('simulations')
      .select('scenario_json, committed')
      .eq('user_id', userId)
      .eq('source_week', weekTag)
      .maybeSingle();

    if (!cacheErr && cached && cached.scenario_json) {
      if (cached.scenario_json.length === 0) {
        console.log('[API] Found empty array in cache, deleting it to force regeneration');
        await supabaseAdmin.from('simulations').delete().eq('user_id', userId).eq('source_week', weekTag);
      } else {
        // Also store in memory for commit fallback
        simCache.set(cacheKey(userId, weekTag), {
          scenarios: cached.scenario_json as SimulationScenario[],
          committed: cached.committed,
        });

        res.json({
          data: cached.scenario_json,
          committed: cached.committed,
          cached: true,
          error: null,
        });
        return;
      }
    }
  } catch {
    // Table may not exist — fall through to in-memory or generation
  }

  // 2. Check in-memory cache
  const memCached = simCache.get(cacheKey(userId, weekTag));
  if (memCached) {
    res.json({
      data: memCached.scenarios,
      committed: memCached.committed,
      cached: true,
      error: null,
    });
    return;
  }

  // 3. Generate new
  const result = await generateSimulation(userId, weekTag);

  if (result.error || !result.data) {
    res.json({ data: null, committed: false, cached: false, error: result.error ?? 'Simulation failed' });
    return;
  }

  // Store in memory fallback
  simCache.set(cacheKey(userId, weekTag), { scenarios: result.data, committed: false });

  res.json({ data: result.data, committed: false, cached: false, error: null });
});

// ── POST /api/simulation/:id/commit ───────────────────────────────
router.post('/:id/commit', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const simId = req.params.id;
  const { weekTag } = req.body;

  if (!weekTag) {
    res.status(400).json({ success: false, error: 'weekTag required in body' });
    return;
  }

  // 1. Try Supabase first, then in-memory fallback
  let scenarios: SimulationScenario[] | null = null;
  let alreadyCommitted = false;

  try {
    const { data: simRow, error } = await supabaseAdmin
      .from('simulations')
      .select('scenario_json, committed')
      .eq('user_id', userId)
      .eq('source_week', weekTag)
      .maybeSingle();

    if (!error && simRow) {
      scenarios = simRow.scenario_json as SimulationScenario[];
      alreadyCommitted = simRow.committed;
    }
  } catch {
    // Table may not exist — use in-memory
  }

  // Fall back to in-memory cache
  if (!scenarios) {
    const memCached = simCache.get(cacheKey(userId, weekTag));
    if (memCached) {
      scenarios = memCached.scenarios;
      alreadyCommitted = memCached.committed;
    }
  }

  if (!scenarios) {
    res.status(404).json({ success: false, error: 'Simulation not found. Try generating again.' });
    return;
  }

  if (alreadyCommitted) {
    res.status(400).json({ success: false, error: 'Simulation already committed this week' });
    return;
  }

  const scenario = scenarios.find(s => s.id === simId);
  if (!scenario) {
    res.status(404).json({ success: false, error: 'Timeline ID not found in simulation' });
    return;
  }

  // 2. Add real goals
  let goalsCreated = 0;
  for (const newGoal of scenario.newGoals) {
    try {
      const { error: insertErr } = await supabaseAdmin
        .from('goals')
        .insert({
          user_id: userId,
          content: newGoal,
          domain: 'simulation',
          week_tag: weekTag,
          status: 'pending',
          created_at: new Date().toISOString(),
        });

      if (!insertErr) goalsCreated++;
    } catch {
      console.error(`[Simulation] Failed to create goal: ${newGoal}`);
    }
  }

  // 3. Store commit memory in MemBrain
  try {
    await membrain.addMemory(
      `Committed to timeline "${scenario.title}". Goals created: ${scenario.newGoals.join(', ')}`,
      [`type.goal`, `status.pending`, `container.${userId}`],
      'simulation_commit'
    );
  } catch {
    // non-critical
  }

  // 4. Mark committed
  try {
    await supabaseAdmin
      .from('simulations')
      .update({ committed: true })
      .eq('user_id', userId)
      .eq('source_week', weekTag);
  } catch {
    // Table may not exist
  }

  // Also update in-memory
  const memEntry = simCache.get(cacheKey(userId, weekTag));
  if (memEntry) memEntry.committed = true;

  res.json({ success: true, goalsCreated, error: null });
});

export default router;
