import { Router, Request, Response } from 'express';
import { authMiddleware, supabaseAdmin } from '../middleware/auth';
import { membrain } from '../services/MembrainClient';

const router = Router();

// GET /api/checkin/today
router.get('/today', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).userId;
    const today = new Date().toISOString().split('T')[0];

    const { data, error } = await supabaseAdmin
      .from('daily_checkins')
      .select('*')
      .eq('user_id', userId)
      .eq('date', today);

    if (error) {
      console.error('[Checkin GET /today] Supabase error:', error.message, error.code);
      // If table doesn't exist, return empty gracefully
      if (error.code === '42P01' || error.message.includes('does not exist')) {
        res.json({ morning: null, evening: null });
        return;
      }
      res.status(500).json({ error: error.message });
      return;
    }

    const morning = data?.find((d: any) => d.type === 'morning') || null;
    const evening = data?.find((d: any) => d.type === 'evening') || null;

    res.json({ morning, evening });
  } catch (err: any) {
    console.error('[Checkin GET /today] Uncaught:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/checkin/history
router.get('/history', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).userId;
    const days = parseInt((req.query.days as string) || '30', 10);
    
    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - days);
    
    const { data, error } = await supabaseAdmin
      .from('daily_checkins')
      .select('*')
      .eq('user_id', userId)
      .gte('date', pastDate.toISOString().split('T')[0])
      .order('date', { ascending: false });

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }

    res.json({ history: data });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/checkin/morning (Manual Override)
router.post('/morning', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).userId;
    const { goals } = req.body as { goals: string[] };
    const today = new Date().toISOString().split('T')[0];

    let memoryId: string | null = null;
    try {
      const nodeRes = await membrain.addMemory(
        `Morning intent [${today}]: ${goals.join(', ')}`,
        ['source.user-input', `temporal.${today}`],
        'intent'
      );
      if (nodeRes.data) {
        memoryId = nodeRes.data;
      }
    } catch (e) {
      console.error("Membrain memory creation failed:", e);
    }

    const { data, error } = await supabaseAdmin
      .from('daily_checkins')
      .upsert({
        user_id: userId,
        date: today,
        type: 'morning',
        top_3_goals: goals,
        membrain_memory_id: memoryId
      }, { onConflict: 'user_id,date,type' })
      .select()
      .single();

    if (error) {
      console.error('[Checkin POST /morning] Supabase error:', error.message, error.code);
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ checkin: data });
  } catch (err: any) {
    console.error('[Checkin POST /morning] Uncaught:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/checkin/respond (Evening Reflection)
router.post('/respond', authMiddleware, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = (req as any).userId;
    const { action, date, energy_level, reflection_text } = req.body;
    const targetDate = date || new Date().toISOString().split('T')[0];

    // 1. Find morning checkin to update the MemBrain node
    const { data: morning } = await supabaseAdmin
      .from('daily_checkins')
      .select('*')
      .eq('user_id', userId)
      .eq('date', targetDate)
      .eq('type', 'morning')
      .single();

    if (morning?.membrain_memory_id && action) {
      const formattedAction = action === 'yes' ? 'completed' : action;
      const statusTag = `status.${formattedAction}`; 
      try {
        // Since V1 API lacks update_tags, we add a new contextual memory
        await membrain.addMemory(
          `Morning intent [${targetDate}] outcome: ${formattedAction}`,
          [statusTag, `temporal.${targetDate}`],
          'intent_outcome'
        );
      } catch (e) {
        console.error("Failed to update Membrain tags:", e);
      }
    }

    // 2. Upsert evening reflection
    const { data: evening, error } = await supabaseAdmin
      .from('daily_checkins')
      .upsert({
        user_id: userId,
        date: targetDate,
        type: 'evening',
        reflection_text: reflection_text || `Action: ${action}`,
        energy_level: energy_level || null
      }, { onConflict: 'user_id,date,type' })
      .select()
      .single();

    if (error) {
      res.status(500).json({ error: error.message });
      return;
    }
    res.json({ success: true, evening });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
