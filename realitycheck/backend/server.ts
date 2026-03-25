import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Supabase client for backend verification
const supabaseUrl = process.env.SUPABASE_URL || 'https://vezospgzgeggkegtdkdn.supabase.co';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'YOUR_SERVICE_KEY_HERE';
const supabase = createClient(supabaseUrl, supabaseServiceKey);

// MemBrain API Config
const MEMBRAIN_API_URL = process.env.MEMBRAIN_API_URL || 'https://mem-brain-api-cutover-v4-production.up.railway.app';
const MEMBRAIN_API_KEY = process.env.MEMBRAIN_API_KEY || 'mb_live_RP-MNjUM0a_VlqUUejiYLQyTn51ITmLS4Bdk385tjug';

// Auth Middleware to protect routes
const requireAuth = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }

  const { data: { user }, error } = await supabase.auth.getUser(token);
  
  if (error || !user) {
    return res.status(401).json({ error: 'Session expired, please log in again' });
  }
  
  // Attach user to request
  (req as any).user = user;
  next();
};

app.get('/health', (req, res) => {
  res.json({ status: 'healthy' });
});

// Goal Ingestion Route
app.post('/api/goals', requireAuth, async (req, res) => {
  try {
    const { goalText, targetHoursPerDay, appCategory } = req.body;
    const user = (req as any).user;

    if (!goalText || !targetHoursPerDay || !appCategory) {
      return res.status(400).json({ error: 'Missing required goal fields' });
    }

    // Prepare memory payload for MemBrain
    const memoryData = {
      mode: 'add',
      userId: user.id,
      content: `User wants to limit their ${appCategory} usage to ${targetHoursPerDay} hours per day. Goal: ${goalText}`,
      tags: ['type.user_goal', `domain.${appCategory.toLowerCase()}`, `user.${user.id}`]
    };

    // Send to MemBrain API (simulating the graph-based storage)
    const memBrainRes = await fetch(`${MEMBRAIN_API_URL}/memories`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': MEMBRAIN_API_KEY
      },
      body: JSON.stringify(memoryData)
    });

    if (memBrainRes.status === 429) {
       return res.status(429).json({ error: 'AI is taking longer than expected, please retry' });
    }
    
    if (memBrainRes.status === 403) {
       return res.status(403).json({ error: 'Memory limit reached — upgrade your plan' });
    }

    if (!memBrainRes.ok) {
       throw new Error(`MemBrain API Error: ${memBrainRes.statusText}`);
    }

    const savedMemory = await memBrainRes.json();
    
    // Also store the goal in Supabase for standard relational queries if needed
    const { error: dbError } = await supabase
      .from('goals')
      .insert({
        user_id: user.id,
        goal_text: goalText,
        target_hours: targetHoursPerDay,
        app_category: appCategory,
        membrain_id: savedMemory.id || null
      });

    if (dbError) {
      console.error('DB Error:', dbError);
      // Not exposing raw error to client, just generic failure
      return res.status(500).json({ error: 'Failed to save goal to database' });
    }

    res.json({ data: { message: 'Goal successfully saved and analyzed', goal: memoryData }, error: null });
    
  } catch (error: any) {
    console.error('Goal Ingestion Error:', error);
    res.status(500).json({ error: 'An unexpected error occurred while processing your goal' });
  }
});

app.listen(port, () => {
  console.log(`Backend server running at http://localhost:${port}`);
});
