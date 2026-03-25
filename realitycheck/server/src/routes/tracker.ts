import { Router } from 'express';
import { supabaseAdmin } from '../middleware/auth';

const router = Router();

/**
 * GET /api/tracker/raw?week=week.2026-W13
 * 
 * Fetches the entire raw behavioral dump from Supabase
 * so the frontend can display the total panopticon feed.
 */
router.get('/raw', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: 'Unauthorized' });
    const token = authHeader.replace('Bearer ', '');
    const { data: { user } } = await supabaseAdmin.auth.getUser(token);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    // Fetch raw behavioral telemetry events logged by the system
    const { data: events, error } = await supabaseAdmin
      .from('behavioral_events')
      .select('*')
      .eq('user_id', user.id)
      .order('timestamp', { ascending: false })
      .limit(200);

    if (error) {
      throw new Error(error.message);
    }

    // Format them into a generic 'node' structure for the Panopticon tracker
    const nodes = (events || []).map(e => ({
      id: e.id,
      type: e.event_type || 'system_event',
      label: e.raw_data?.appName ?? e.raw_data?.package ?? e.event_type ?? 'Unknown Activity',
      start_time: e.timestamp,
      raw_data: e.raw_data
    }));

    res.json({ data: { nodes, edges: [] } });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
