import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { TrendingUp, TrendingDown, Minus, ChevronDown, ChevronUp, Lightbulb } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const API_URL = import.meta.env.VITE_API_URL;

interface Breakdown {
  goalCompletion: number;
  screenTimeRatio: number;
  intentConsistency: number;
  streakBonus: number;
}

interface ScoreData {
  score: number;
  grade: string;
  breakdown: Breakdown;
  insight: string;
  trend: string;
  last_4_weeks: { week_tag: string; score: number }[];
}

const GRADE_COLORS: Record<string, string> = {
  S: '#39FF6F',
  A: '#00F5E4',
  B: '#4D9FFF',
  C: '#FFB347',
  D: '#FF4567',
  F: '#FF4567',
};

function ringColor(score: number): string {
  if (score >= 80) return '#39FF6F';
  if (score >= 50) return '#FFB347';
  return '#FF4567';
}

function ringGlow(score: number): string {
  if (score >= 80) return 'rgba(57,255,111,0.4)';
  if (score >= 50) return 'rgba(255,179,71,0.3)';
  return 'rgba(255,69,103,0.4)';
}

const BAR_CONFIG = [
  { key: 'goalCompletion' as const, label: 'Goal Completion', max: 40, color: '#00F5E4' },
  { key: 'screenTimeRatio' as const, label: 'Screen Ratio', max: 30, color: '#39FF6F' },
  { key: 'intentConsistency' as const, label: 'Consistency', max: 20, color: '#FFB347' },
  { key: 'streakBonus' as const, label: 'Streak Bonus', max: 10, color: '#9B5CFF' },
];

export default function RealityScoreCard() {
  const { session } = useAuth();
  const [data, setData] = useState<ScoreData | null>(null);
  const [showTips, setShowTips] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session?.access_token) return;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/score`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const json = await res.json();
        if (json.data) setData(json.data);
      } catch { /* silent */ }
      setLoading(false);
    })();
  }, [session?.access_token]);

  if (loading) {
    return (
      <div className="animate-pulse flex items-center justify-center h-48" style={{
        background: 'var(--rc-bg-deep)',
        border: '1px solid var(--rc-border-subtle)',
        borderRadius: '8px',
        padding: '24px',
      }}>
        <span style={{ color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', fontSize: '12px' }}>Computing Reality Score...</span>
      </div>
    );
  }

  if (!data) return null;

  const { score, grade, breakdown, insight, trend, last_4_weeks } = data;
  const color = ringColor(score);
  const glow = ringGlow(score);
  const circumference = 2 * Math.PI * 52;
  const offset = circumference - (score / 100) * circumference;

  const prevScore = last_4_weeks.length >= 2 ? last_4_weeks[last_4_weeks.length - 2]?.score : undefined;
  const delta = prevScore !== undefined ? score - prevScore : undefined;

  const tips: string[] = [];
  if (breakdown.goalCompletion < 40) {
    const needed = Math.ceil(((40 - breakdown.goalCompletion) / 40) * 7);
    tips.push(`Complete ${needed} more goals: +${40 - breakdown.goalCompletion} pts`);
  }
  if (breakdown.screenTimeRatio < 25) {
    tips.push(`Reduce distractions to <1h/day: +${25 - breakdown.screenTimeRatio} pts`);
  }
  if (breakdown.intentConsistency < 18) {
    tips.push(`Complete daily check-ins: +${18 - breakdown.intentConsistency} pts`);
  }
  if (breakdown.streakBonus < 10) {
    tips.push(`Maintain ${Math.ceil((10 - breakdown.streakBonus) / 2)} more streaks: +${10 - breakdown.streakBonus} pts`);
  }

  const sparkScores = last_4_weeks.map(w => w.score);
  const sparkMin = Math.min(...sparkScores, 0);
  const sparkMax = Math.max(...sparkScores, 100);
  const sparkRange = sparkMax - sparkMin || 1;

  return (
    <div style={{
      background: 'var(--rc-bg-deep)',
      border: '1px solid var(--rc-border-subtle)',
      borderRadius: '8px',
      padding: '20px',
      position: 'relative',
      overflow: 'hidden',
    }}>
      <div className="flex items-start gap-5">
        {/* ── Ring ── */}
        <div className="relative flex-shrink-0 w-28 h-28">
          <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
            <circle cx="60" cy="60" r="52" fill="none" stroke="var(--rc-bg-surface)" strokeWidth="8" />
            <motion.circle
              cx="60" cy="60" r="52"
              fill="none"
              stroke={color}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 1.5, ease: 'easeOut' }}
              style={{ filter: `drop-shadow(0 0 8px ${glow})` }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className="text-3xl font-black tracking-tight"
              style={{ color: GRADE_COLORS[grade] ?? color, fontFamily: 'var(--rc-font-display)' }}
            >
              {grade}
            </span>
            <span style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', letterSpacing: '0.15em', textTransform: 'uppercase' }}>
              {score}/100
            </span>
          </div>
        </div>

        {/* ── Right side ── */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--rc-text-accent)', fontWeight: 500 }}>
              Reality Score
            </h3>
            {trend === 'improving' && <TrendingUp className="w-4 h-4" style={{ color: 'var(--rc-neon-green)' }} />}
            {trend === 'declining' && <TrendingDown className="w-4 h-4" style={{ color: 'var(--rc-neon-red)' }} />}
            {trend === 'stable' && <Minus className="w-4 h-4" style={{ color: 'var(--rc-text-tertiary)' }} />}
          </div>

          {delta !== undefined && (
            <span style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', color: delta >= 0 ? 'var(--rc-neon-green)' : 'var(--rc-neon-red)' }}>
              vs last week: {delta >= 0 ? '+' : ''}{delta}
            </span>
          )}

          {/* ── Breakdown bars ── */}
          <div className="mt-3 space-y-1.5">
            {BAR_CONFIG.map(({ key, label, max, color: barColor }) => {
              const val = breakdown[key];
              const pct = (val / max) * 100;
              return (
                <div key={key} className="flex items-center gap-2">
                  <span style={{ fontSize: '9px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', width: '80px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                  <div className="flex-1 h-2 rounded-sm overflow-hidden" style={{ background: 'var(--rc-bg-surface)' }}>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 1, ease: 'easeOut', delay: 0.3 }}
                      className="h-full rounded-sm"
                      style={{ backgroundColor: barColor, boxShadow: `0 0 6px ${barColor}40` }}
                    />
                  </div>
                  <span style={{ fontSize: '9px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', width: '48px', textAlign: 'right' }}>
                    {val}/{max}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── AI Insight ── */}
      <p style={{ marginTop: '12px', fontSize: '11px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-secondary)', fontStyle: 'italic', lineHeight: 1.6 }}>
        {insight}
      </p>

      {/* ── 4-week sparkline ── */}
      {sparkScores.length >= 2 && (
        <div className="mt-3 flex items-end gap-1 h-8">
          {sparkScores.map((s, i) => {
            const h = ((s - sparkMin) / sparkRange) * 28 + 4;
            return (
              <div key={i} className="flex flex-col items-center gap-0.5 flex-1">
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: h }}
                  transition={{ duration: 0.6, delay: i * 0.1 }}
                  className="w-full max-w-[24px] rounded-sm"
                  style={{
                    backgroundColor: s >= 80 ? '#39FF6F' : s >= 50 ? '#FFB347' : '#FF4567',
                    opacity: i === sparkScores.length - 1 ? 1 : 0.5,
                  }}
                />
                <span style={{ fontSize: '7px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)' }}>{s}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Tips (collapsible) ── */}
      {tips.length > 0 && (
        <div className="mt-3 pt-2" style={{ borderTop: '1px solid var(--rc-border-subtle)' }}>
          <button
            onClick={() => setShowTips(!showTips)}
            className="flex items-center gap-1.5 transition-colors"
            style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-neon-amber)', letterSpacing: '0.15em', textTransform: 'uppercase', background: 'none', border: 'none', cursor: 'pointer' }}
          >
            <Lightbulb className="w-3 h-3" />
            Earn more points
            {showTips ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          <AnimatePresence>
            {showTips && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <ul className="mt-2 space-y-1">
                  {tips.map((tip, i) => (
                    <li key={i} className="flex items-start gap-1.5" style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-secondary)' }}>
                      <span style={{ color: 'var(--rc-neon-amber)', marginTop: '2px' }}>→</span>
                      {tip}
                    </li>
                  ))}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
