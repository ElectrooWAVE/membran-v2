import { supabaseAdmin } from '../middleware/auth';

export type DayColor = 'green' | 'amber' | 'red' | 'gray';

export interface DayScoreResult {
  score: number;
  color: DayColor;
  goalsCompleted: number;
  screenHours: number;
}

/**
 * Compute the daily behavioral score based on goal completion and screen time.
 * @param userId - the user UUID
 * @param date - YYYY-MM-DD string
 */
export async function computeDayScore(userId: string, date: string): Promise<DayScoreResult> {
  // 1. Fetch daily checkins for this date
  const { data: checkins } = await supabaseAdmin
    .from('daily_checkins')
    .select('*')
    .eq('user_id', userId)
    .eq('date', date);

  const morning = checkins?.find(c => c.type === 'morning');
  const evening = checkins?.find(c => c.type === 'evening');

  let total_goals = 0;
  let goals_completed = 0;

  if (morning && Array.isArray(morning.top_3_goals)) {
    total_goals = morning.top_3_goals.length;
  }

  // Infer goals completed from the evening reflection_text
  if (evening && evening.reflection_text) {
    const text = evening.reflection_text.toLowerCase();
    if (text.includes('action: yes')) {
      goals_completed = total_goals;
    } else if (text.includes('action: partial')) {
      goals_completed = Math.max(1, Math.floor(total_goals / 2));
    } else if (text.includes('action: no')) {
      goals_completed = 0;
    }
  }

  // 2. Fetch screen time from behavioral_events
  // Note: the schema officially uses `raw_data`, but `screenTime.ts` inserted via `data`.
  // We'll read both to be safe. We need to query by date. Since timestamp is TIMESTAMPTZ,
  // we filter >= date and < date + 1 day
  const nextDateObj = new Date(date);
  nextDateObj.setDate(nextDateObj.getDate() + 1);
  const nextDateStr = nextDateObj.toISOString().split('T')[0];

  const { data: events } = await supabaseAdmin
    .from('behavioral_events')
    .select('*')
    .eq('user_id', userId)
    .eq('event_type', 'screen-time')
    .gte('timestamp', `${date}T00:00:00.000Z`)
    .lt('timestamp', `${nextDateStr}T00:00:00.000Z`);

  let totalForegroundMs = 0;
  if (events && events.length > 0) {
    for (const evt of events) {
      const payload = evt.raw_data || evt.data || {};
      if (typeof payload.foregroundTimeMs === 'number') {
        totalForegroundMs += payload.foregroundTimeMs;
      }
    }
  }

  const screen_hours = totalForegroundMs / 3600000;

  // 3. SCORING FORMULA
  // distraction_penalty = max(0, screen_hours - 3) * 10
  const distraction_penalty = Math.max(0, screen_hours - 3) * 10;
  
  // completion_rate = (goals / max(total_goals, 1)) * 100
  const completion_rate = (goals_completed / Math.max(total_goals, 1)) * 100;
  
  // day_score = max(0, completion_rate - distraction_penalty)
  const day_score = Math.max(0, Math.round(completion_rate - distraction_penalty));

  // 4. COLOR LOGIC
  let color: DayColor = 'gray';
  
  if (total_goals === 0 && screen_hours === 0) {
    color = 'gray';
  } else if (day_score >= 70) {
    color = 'green';
  } else if (day_score >= 40) {
    color = 'amber';
  } else {
    color = 'red';
  }

  return { score: day_score, color, goalsCompleted: goals_completed, screenHours: screen_hours };
}
