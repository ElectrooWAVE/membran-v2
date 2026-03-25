import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';

const router = Router();

// GET /api/graph?week=week.2026-WXX
router.get('/', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  const userId = (req as any).userId as string;
  const weekTag = req.query.week as string;

  if (!weekTag) {
    res.json({ data: { nodes: [], edges: [] }, error: 'week param required' });
    return;
  }

  try {
    const nodes: any[] = [];
    const edges: any[] = [];

    // Central user node
    nodes.push({ id: 'user', label: 'You', type: 'type.user' });

    // Fetch Goals
    const { data: goals } = await supabaseAdmin
      .from('goals')
      .select('*')
      .eq('user_id', userId)
      .eq('week_tag', weekTag);
    
    if (goals) {
      goals.forEach(g => {
        nodes.push({ id: `goal_${g.id}`, label: g.content, type: 'type.goal', status: g.status });
        edges.push({ source: 'user', target: `goal_${g.id}`, relation: 'has_goal' });
      });
    }

    // Fetch Behavioral Events (Screen Time)
    const { data: events } = await supabaseAdmin
      .from('behavioral_events')
      .select('*')
      .eq('user_id', userId)
      .eq('event_type', 'screen-time')
      .order('timestamp', { ascending: false })
      .limit(20);

    if (events) {
      events.forEach(e => {
        const pkg = e.raw_data?.appName ?? e.raw_data?.package ?? 'Unknown App';
        const mins = e.raw_data?.minutes || 0;
        nodes.push({ id: `st_${e.id}`, label: `${pkg} (${mins}m)`, type: 'type.screen-time' });
        edges.push({ source: 'user', target: `st_${e.id}`, relation: 'used_app' });
      });
    }

    // Fetch Simulations
    const { data: sims } = await supabaseAdmin
      .from('simulations')
      .select('*')
      .eq('user_id', userId)
      .eq('source_week', weekTag)
      .maybeSingle();
      
    if (sims && Array.isArray(sims.scenario_json)) {
      sims.scenario_json.forEach((sc: any, i: number) => {
        nodes.push({ id: `sim_${i}`, label: sc.title, type: 'type.simulation' });
        edges.push({ source: 'user', target: `sim_${i}`, relation: 'simulates' });
        
        // Outcomes
        sc.predictedOutcomes?.forEach((out: string, j: number) => {
          nodes.push({ id: `out_${i}_${j}`, label: out, type: 'type.outcome' });
          edges.push({ source: `sim_${i}`, target: `out_${i}_${j}`, relation: 'predicts' });
        });
      });
    }

    // Synthesize connections to highlight Reality Gaps (creating Hubs)
    const missedGoals = nodes.filter(n => n.type === 'type.goal' && n.status === 'missed');
    const screenTimes = nodes.filter(n => n.type === 'type.screen-time');
    
    if (missedGoals.length > 0 && screenTimes.length > 0) {
      // Create a Hub out of the highest screen time
      const topApp = screenTimes[0];
      missedGoals.forEach(mg => {
        edges.push({ source: topApp.id, target: mg.id, relation: 'interfered_with' });
      });
    }

    res.json({ data: { nodes, edges }, error: null });
  } catch (err) {
    console.error('[Graph] Error:', err);
    res.json({ data: { nodes: [], edges: [] }, error: 'Failed to build graph' });
  }
});

// GET /api/graph/neighborhood/:nodeId
router.get('/neighborhood/:nodeId', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  res.json({
    data: {
      nodes: [
        { id: `exp_${Date.now()}`, label: 'Context Expanded', type: 'type.outcome' }
      ],
      edges: [
        { source: req.params.nodeId, target: `exp_${Date.now()}`, relation: 'contains' }
      ]
    },
    error: null
  });
});

export default router;
