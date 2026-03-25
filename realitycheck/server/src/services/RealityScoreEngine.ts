import OpenAI from 'openai';
import { supabaseAdmin } from '../middleware/auth';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export interface RealityScoreResult {
  score: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
  breakdown: {
    goalCompletion: number;
    screenTimeRatio: number;
    intentConsistency: number;
    streakBonus: number;
  };
  insight: string;
  trend: 'improving' | 'declining' | 'stable' | 'no_data';
}

type Grade = RealityScoreResult['grade'];

const PRODUCTIVE_APPS = [
  'com.google.android.apps.docs',
  'com.microsoft.office',
  'notion.id',
  'com.todoist',
  'com.google.android.calendar',
  'org.mozilla.firefox',
  'com.microsoft.teams',
  'com.slack',
  'com.github.android',
  'vscode',
  'code',
  'terminal',
  'notion',
  'obsidian',
  'anki',
];

const DISTRACTION_APPS = [
  'com.instagram.android',
  'instagram',
  'com.google.android.youtube',
  'youtube',
  'com.zhiliaoapp.musically',
  'tiktok',
  'com.twitter.android',
  'twitter',
  'com.snapchat.android',
  'snapchat',
  'com.reddit.frontpage',
  'reddit',
  'com.facebook.katana',
  'facebook',
];

function getGrade(score: number): Grade {
  if (score >= 90) return 'S';
  if (score >= 80) return 'A';
  if (score >= 65) return 'B';
  if (score >= 50) return 'C';
  if (score >= 35) return 'D';
  return 'F';
}

// Parse weekTag "week.YYYY-WXX" → date range [monday, sunday]
function weekTagToRange(weekTag: string): { start: string; end: string } {
  const match = weekTag.match(/week\.(\d{4})-W(\d{2})/);
  if (!match) {
    const now = new Date();
    const start = new Date(now);
    start.setDate(now.getDate() - now.getDay() + 1);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { start: start.toISOString().split('T')[0]!, end: end.toISOString().split('T')[0]! };
  }

  const year = parseInt(match[1]!);
  const week = parseInt(match[2]!);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dayOfWeek = jan4.getUTCDay() || 7;
  const monday = new Date(jan4);
  monday.setUTCDate(jan4.getUTCDate() - dayOfWeek + 1 + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  return {
    start: monday.toISOString().split('T')[0]!,
    end: sunday.toISOString().split('T')[0]!,
  };
}

function getPreviousWeekTag(weekTag: string): string {
  const match = weekTag.match(/week\.(\d{4})-W(\d{2})/);
  if (!match) return '';
  let year = parseInt(match[1]!);
  let week = parseInt(match[2]!) - 1;
  if (week < 1) { year--; week = 52; }
  return `week.${year}-W${String(week).padStart(2, '0')}`;
}

function isAppInList(appName: string, list: string[]): boolean {
  const lower = appName.toLowerCase();
  return list.some(a => lower.includes(a.toLowerCase()));
}

export async function computeWeeklyRealityScore(
  userId: string,
  weekTag: string
): Promise<RealityScoreResult> {
  const { start, end } = weekTagToRange(weekTag);
  const endNext = new Date(end);
  endNext.setDate(endNext.getDate() + 1);
  const endNextStr = endNext.toISOString().split('T')[0]!;

  // ── 1. GOAL COMPLETION (0–40 pts) ──────────────────────────────
  const { data: allGoals } = await supabaseAdmin
    .from('goals')
    .select('id, status')
    .eq('user_id', userId)
    .gte('created_at', `${start}T00:00:00.000Z`)
    .lt('created_at', `${endNextStr}T00:00:00.000Z`);

  const totalGoals = allGoals?.length ?? 0;
  const completedGoals = allGoals?.filter(g => g.status === 'completed').length ?? 0;
  const goalCompletion = totalGoals > 0
    ? Math.round((completedGoals / totalGoals) * 40)
    : 0;

  // ── 2. SCREEN TIME RATIO (0–30 pts) ────────────────────────────
  const { data: screenEvents } = await supabaseAdmin
    .from('behavioral_events')
    .select('*')
    .eq('user_id', userId)
    .eq('event_type', 'screen-time')
    .gte('timestamp', `${start}T00:00:00.000Z`)
    .lt('timestamp', `${endNextStr}T00:00:00.000Z`);

  let productiveMs = 0;
  let distractionMs = 0;

  for (const evt of screenEvents ?? []) {
    const payload = evt.raw_data || evt.data || {};
    const appName: string = payload.appName || payload.app_name || payload.packageName || '';
    const foreground: number = payload.foregroundTimeMs ?? 0;

    if (isAppInList(appName, PRODUCTIVE_APPS)) {
      productiveMs += foreground;
    } else if (isAppInList(appName, DISTRACTION_APPS)) {
      distractionMs += foreground;
    }
  }

  const prodHours = productiveMs / 3600000;
  const distHours = distractionMs / 3600000;
  const ratio = prodHours / Math.max(prodHours + distHours, 0.001);
  const screenTimeRatio = Math.round(ratio * 30);

  // ── 3. INTENT CONSISTENCY (0–20 pts) ────────────────────────────
  const { data: checkins } = await supabaseAdmin
    .from('daily_checkins')
    .select('type')
    .eq('user_id', userId)
    .gte('date', start)
    .lte('date', end);

  const morningCount = checkins?.filter(c => c.type === 'morning').length ?? 0;
  const eveningCount = checkins?.filter(c => c.type === 'evening').length ?? 0;
  const intentConsistency = Math.round(((morningCount + eveningCount) / 14) * 20);

  // ── 4. STREAK BONUS (0–10 pts) ──────────────────────────────────
  const { data: streaks } = await supabaseAdmin
    .from('streaks')
    .select('current_streak')
    .eq('user_id', userId)
    .gt('current_streak', 0);

  const activeStreaks = streaks?.length ?? 0;
  const streakBonus = Math.min(activeStreaks * 2, 10);

  // ── 5. TOTAL SCORE ──────────────────────────────────────────────
  const score = Math.round(
    Math.min(100, goalCompletion + screenTimeRatio + intentConsistency + streakBonus)
  );
  const grade = getGrade(score);

  // ── 6. AI INSIGHT ───────────────────────────────────────────────
  let insight = `This week, you scored ${score}/100.`;
  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 60,
      temperature: 0.7,
      messages: [
        {
          role: 'system',
          content: 'You write one-sentence behavioral insights. Be specific, not generic. Start with "This week,".',
        },
        {
          role: 'user',
          content: `Given: score=${score}, goal_completion=${totalGoals > 0 ? Math.round((completedGoals / totalGoals) * 100) : 0}%, screen_time_ratio=${Math.round(ratio * 100)}%, productive_hours=${prodHours.toFixed(1)}, distraction_hours=${distHours.toFixed(1)}, active_streaks=${activeStreaks}, morning_checkins=${morningCount}/7, evening_checkins=${eveningCount}/7. Write ONE sentence of insight starting with 'This week,'. Be specific, not generic.`,
        },
      ],
    });
    insight = completion.choices[0]?.message?.content?.trim() ?? insight;
  } catch {
    // Fallback to template insight
  }

  // ── 7. TREND ────────────────────────────────────────────────────
  const prevWeekTag = getPreviousWeekTag(weekTag);
  let trend: RealityScoreResult['trend'] = 'no_data';

  if (prevWeekTag) {
    const { data: prevScore } = await supabaseAdmin
      .from('weekly_scores')
      .select('score')
      .eq('user_id', userId)
      .eq('week_tag', prevWeekTag)
      .single();

    if (prevScore) {
      const delta = score - prevScore.score;
      if (delta > 10) trend = 'improving';
      else if (delta < -10) trend = 'declining';
      else trend = 'stable';
    }
  }

  return {
    score,
    grade,
    breakdown: { goalCompletion, screenTimeRatio, intentConsistency, streakBonus },
    insight,
    trend,
  };
}
