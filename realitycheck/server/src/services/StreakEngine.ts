import { supabaseAdmin } from '../middleware/auth';
import { membrain } from './MembrainClient';

export interface StreakResult {
  currentStreak: number;
  longestStreak: number;
  todayVerified: boolean;
  evidenceMemoryIds: string[];
  breakReason?: string;
}

type Domain = 'fitness' | 'study' | 'work' | 'sleep' | 'nutrition' | 'social';

interface DayEvidence {
  verified: boolean;
  reason?: string;
  memoryIds: string[];
}

// ── Helper: fetch behavioral events for a date range ──────────────
async function getScreenEvents(userId: string, date: string) {
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  const nextStr = next.toISOString().split('T')[0];

  const { data } = await supabaseAdmin
    .from('behavioral_events')
    .select('*')
    .eq('user_id', userId)
    .eq('event_type', 'screen-time')
    .gte('timestamp', `${date}T00:00:00.000Z`)
    .lt('timestamp', `${nextStr}T00:00:00.000Z`);

  return data ?? [];
}

// ── Helper: fetch checkins for a date ─────────────────────────────
async function getCheckins(userId: string, date: string) {
  const { data } = await supabaseAdmin
    .from('daily_checkins')
    .select('*')
    .eq('user_id', userId)
    .eq('date', date);

  return data ?? [];
}

// ── Helper: goals completed for a domain on a date ────────────────
async function getGoalsForDomain(userId: string, date: string, domain: string) {
  const { data } = await supabaseAdmin
    .from('goals')
    .select('*')
    .eq('user_id', userId)
    .eq('domain', domain)
    .eq('status', 'completed')
    .gte('created_at', `${date}T00:00:00.000Z`)
    .lt('created_at', `${new Date(new Date(date).getTime() + 86400000).toISOString().split('T')[0]}T00:00:00.000Z`);

  return data ?? [];
}

// ── Helper: total foreground hours from events ────────────────────
function totalScreenHours(events: any[]): number {
  let ms = 0;
  for (const evt of events) {
    const payload = evt.raw_data || evt.data || {};
    if (typeof payload.foregroundTimeMs === 'number') ms += payload.foregroundTimeMs;
  }
  return ms / 3600000;
}

// ── Helper: check for distraction apps ────────────────────────────
function distractionMinutes(events: any[], apps: string[]): number {
  let totalMs = 0;
  for (const evt of events) {
    const payload = evt.raw_data || evt.data || {};
    const appName = (payload.appName || payload.app_name || '').toLowerCase();
    if (apps.some(a => appName.includes(a.toLowerCase()))) {
      totalMs += (payload.foregroundTimeMs ?? 0);
    }
  }
  return totalMs / 60000;
}

// ── Per-domain verification logic ─────────────────────────────────
async function verifyDay(userId: string, date: string, domain: Domain): Promise<DayEvidence> {
  const checkins = await getCheckins(userId, date);
  const events = await getScreenEvents(userId, date);
  const completedGoals = await getGoalsForDomain(userId, date, domain);

  // Also check daily_checkins goals for domain
  const morning = checkins.find(c => c.type === 'morning');
  const evening = checkins.find(c => c.type === 'evening');
  const hasCheckinGoal = morning?.top_3_goals?.some((g: string) =>
    g.toLowerCase().includes(domain)
  );
  const reflectionDone = evening?.reflection_text?.toLowerCase().includes('action: yes');

  const goalCompleted = completedGoals.length > 0 || (hasCheckinGoal && reflectionDone);

  // Try to get MemBrain evidence (non-blocking)
  let memoryIds: string[] = [];
  try {
    const mbRes = await membrain.searchMemories(`${domain} ${date}`, 3, 'raw');
    if (mbRes.data && Array.isArray(mbRes.data)) {
      memoryIds = (mbRes.data as any[])
        .filter(m => m?.id)
        .map(m => m.id)
        .slice(0, 3);
    }
  } catch { /* MemBrain down — proceed without */ }

  switch (domain) {
    case 'fitness': {
      if (!goalCompleted) return { verified: false, reason: 'No completed fitness goal', memoryIds };
      // Screen during gym time < 0.5h (approximate: total screen < 8h is lenient enough)
      const hrs = totalScreenHours(events);
      if (hrs > 8) return { verified: false, reason: 'Excessive screen time during gym hours', memoryIds };
      return { verified: true, memoryIds };
    }

    case 'study': {
      if (!goalCompleted) return { verified: false, reason: 'Study goal not completed', memoryIds };
      const distMins = distractionMinutes(events, ['youtube', 'instagram', 'tiktok']);
      if (distMins > 30) return { verified: false, reason: `YouTube/Instagram/TikTok exceeded 30min (${Math.round(distMins)}min)`, memoryIds };
      return { verified: true, memoryIds };
    }

    case 'work': {
      if (!goalCompleted) return { verified: false, reason: 'Work goal not completed', memoryIds };
      const productiveHrs = totalScreenHours(events);
      if (productiveHrs < 2) return { verified: false, reason: `Productive screen time under 2h (${productiveHrs.toFixed(1)}h)`, memoryIds };
      return { verified: true, memoryIds };
    }

    case 'sleep': {
      // Check for zero foreground events between 10 PM — 6 AM (>7h of no activity)
      const nightStart = new Date(`${date}T22:00:00.000Z`);
      const nightEnd = new Date(`${date}T06:00:00.000Z`);
      nightEnd.setDate(nightEnd.getDate() + 1);

      const { data: nightEvents } = await supabaseAdmin
        .from('behavioral_events')
        .select('id')
        .eq('user_id', userId)
        .eq('event_type', 'screen-time')
        .gte('timestamp', nightStart.toISOString())
        .lt('timestamp', nightEnd.toISOString());

      if ((nightEvents?.length ?? 0) > 2) {
        return { verified: false, reason: 'Device active during sleep window (10PM–6AM)', memoryIds };
      }
      return { verified: true, memoryIds };
    }

    case 'nutrition': {
      if (!goalCompleted) return { verified: false, reason: 'No completed nutrition goal', memoryIds };
      return { verified: true, memoryIds };
    }

    case 'social': {
      if (!goalCompleted) return { verified: false, reason: 'No completed social goal', memoryIds };
      return { verified: true, memoryIds };
    }

    default:
      return { verified: false, reason: 'Unknown domain', memoryIds };
  }
}

// ── Main: compute streak for a domain ─────────────────────────────
export async function computeStreakForDomain(
  userId: string,
  domain: string
): Promise<StreakResult> {
  const d = domain as Domain;
  const today = new Date();
  const todayStr = today.toISOString().split('T')[0]!;

  // Check today first
  const todayEvidence = await verifyDay(userId, todayStr, d);

  // Walk backwards from yesterday counting consecutive verified days
  let currentStreak = 0;
  const allMemoryIds: string[] = [...todayEvidence.memoryIds];
  let breakReason: string | undefined;

  // Start from yesterday
  const cursor = new Date(today);
  cursor.setDate(cursor.getDate() - 1);

  for (let i = 0; i < 365; i++) {
    const dateStr = cursor.toISOString().split('T')[0]!;
    const evidence = await verifyDay(userId, dateStr, d);

    if (evidence.verified) {
      currentStreak++;
      allMemoryIds.push(...evidence.memoryIds);
    } else {
      breakReason = evidence.reason;
      break;
    }

    cursor.setDate(cursor.getDate() - 1);
  }

  // If today is also verified, add it to current streak
  if (todayEvidence.verified) {
    currentStreak++;
  }

  // Fetch longest from DB to compare (or default to currentStreak)
  const { data: existing } = await supabaseAdmin
    .from('streaks')
    .select('longest_streak')
    .eq('user_id', userId)
    .eq('domain', domain)
    .single();

  const longestStreak = Math.max(currentStreak, existing?.longest_streak ?? 0);

  return {
    currentStreak,
    longestStreak,
    todayVerified: todayEvidence.verified,
    evidenceMemoryIds: [...new Set(allMemoryIds)].slice(0, 20),
    breakReason: currentStreak === 0 ? breakReason : undefined,
  };
}
