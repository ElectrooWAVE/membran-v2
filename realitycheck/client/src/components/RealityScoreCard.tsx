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
  S: '#39ff14',
  A: '#00f3ff',
  B: '#00f3ff',
  C: '#fcee0a',
  D: '#ff8c00',
  F: '#ff003c',
};

function ringColor(score: number): string {
  if (score >= 80) return '#39ff14';
  if (score >= 50) return '#fcee0a';
  return '#ff003c';
}

function ringGlow(score: number): string {
  if (score >= 80) return 'rgba(57,255,20,0.4)';
  if (score >= 50) return 'rgba(252,238,10,0.3)';
  return 'rgba(255,0,60,0.4)';
}

const BAR_CONFIG = [
  { key: 'goalCompletion' as const, label: 'Goal Completion', max: 40, color: '#00f3ff' },
  { key: 'screenTimeRatio' as const, label: 'Screen Ratio', max: 30, color: '#39ff14' },
  { key: 'intentConsistency' as const, label: 'Consistency', max: 20, color: '#fcee0a' },
  { key: 'streakBonus' as const, label: 'Streak Bonus', max: 10, color: '#f472b6' },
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
      <div className="bg-[#0a0a1a] border border-[#00f3ff]/20 p-6 animate-pulse flex items-center justify-center h-48"
        style={{ clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)' }}>
        <span className="text-zinc-600 font-mono text-xs">Computing Reality Score...</span>
      </div>
    );
  }

  if (!data) return null;

  const { score, grade, breakdown, insight, trend, last_4_weeks } = data;
  const color = ringColor(score);
  const glow = ringGlow(score);
  const circumference = 2 * Math.PI * 52;
  const offset = circumference - (score / 100) * circumference;

  // Compute previous score for delta
  const prevScore = last_4_weeks.length >= 2 ? last_4_weeks[last_4_weeks.length - 2]?.score : undefined;
  const delta = prevScore !== undefined ? score - prevScore : undefined;

  // Tips: gaps to max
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

  // Sparkline: normalize 4 weeks to 0–40 range
  const sparkScores = last_4_weeks.map(w => w.score);
  const sparkMin = Math.min(...sparkScores, 0);
  const sparkMax = Math.max(...sparkScores, 100);
  const sparkRange = sparkMax - sparkMin || 1;

  return (
    <div
      className="bg-[#0a0a1a] border border-[#00f3ff]/20 p-5 relative overflow-hidden"
      style={{ clipPath: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)' }}
    >
      <div className="flex items-start gap-5">
        {/* ── Ring ── */}
        <div className="relative flex-shrink-0 w-28 h-28">
          <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
            {/* Bg ring */}
            <circle cx="60" cy="60" r="52" fill="none" stroke="#1a1a2e" strokeWidth="8" />
            {/* Score ring */}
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
          {/* Center text */}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className="text-3xl font-black font-mono tracking-tight"
              style={{ color: GRADE_COLORS[grade] ?? color }}
            >
              {grade}
            </span>
            <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest">
              {score}/100
            </span>
          </div>
        </div>

        {/* ── Right side ── */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-mono text-[11px] text-[#00f3ff] uppercase tracking-[0.2em] font-bold">
              Reality Score
            </h3>
            {/* Trend */}
            {trend === 'improving' && <TrendingUp className="w-4 h-4 text-[#39ff14]" />}
            {trend === 'declining' && <TrendingDown className="w-4 h-4 text-[#ff003c]" />}
            {trend === 'stable' && <Minus className="w-4 h-4 text-zinc-500" />}
          </div>

          {delta !== undefined && (
            <span className={`text-[10px] font-mono ${delta >= 0 ? 'text-[#39ff14]' : 'text-[#ff003c]'}`}>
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
                  <span className="text-[9px] font-mono text-zinc-500 w-20 truncate">{label}</span>
                  <div className="flex-1 h-2 bg-[#1a1a2e] rounded-sm overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 1, ease: 'easeOut', delay: 0.3 }}
                      className="h-full rounded-sm"
                      style={{ backgroundColor: barColor, boxShadow: `0 0 6px ${barColor}40` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-zinc-600 w-12 text-right">
                    {val}/{max}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── AI Insight ── */}
      <p className="mt-3 text-[11px] font-mono text-[#00f3ff]/70 italic leading-relaxed">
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
                    backgroundColor: s >= 80 ? '#39ff14' : s >= 50 ? '#fcee0a' : '#ff003c',
                    opacity: i === sparkScores.length - 1 ? 1 : 0.5,
                  }}
                />
                <span className="text-[7px] font-mono text-zinc-600">{s}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Tips (collapsible) ── */}
      {tips.length > 0 && (
        <div className="mt-3 border-t border-[#00f3ff]/10 pt-2">
          <button
            onClick={() => setShowTips(!showTips)}
            className="flex items-center gap-1.5 text-[10px] font-mono text-[#fcee0a] uppercase tracking-widest hover:text-[#fcee0a]/80 transition-colors"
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
                    <li key={i} className="text-[10px] font-mono text-zinc-400 flex items-start gap-1.5">
                      <span className="text-[#fcee0a] mt-0.5">→</span>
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
