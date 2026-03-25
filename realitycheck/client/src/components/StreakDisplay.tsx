import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, ChevronUp, Flame, CheckCircle2, Clock, XCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const API_URL = import.meta.env.VITE_API_URL;

interface StreakData {
  domain: string;
  current_streak: number;
  longest_streak: number;
  last_verified_date: string | null;
  evidence_memory_ids: string[];
  break_reason?: string;
}

const DOMAIN_ICONS: Record<string, string> = {
  fitness: '💪',
  study: '📖',
  work: '💼',
  sleep: '😴',
  nutrition: '🥗',
  social: '🤝',
};

// ── CSS Confetti Keyframes (injected once) ────────────────────────
const CONFETTI_CSS = `
@keyframes confetti-fall {
  0% { transform: translateY(-10px) rotate(0deg); opacity: 1; }
  100% { transform: translateY(60px) rotate(720deg); opacity: 0; }
}
@keyframes confetti-spread {
  0% { transform: translateX(0); }
  100% { transform: translateX(var(--spread)); }
}
.confetti-piece {
  position: absolute;
  width: 6px;
  height: 6px;
  animation: confetti-fall 2s ease-out forwards, confetti-spread 2s ease-out forwards;
}
`;

function injectConfettiCSS() {
  if (document.getElementById('confetti-css')) return;
  const style = document.createElement('style');
  style.id = 'confetti-css';
  style.textContent = CONFETTI_CSS;
  document.head.appendChild(style);
}

// ── Confetti Toast Component ──────────────────────────────────────
function ConfettiToast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, 4000);
    return () => clearTimeout(timer);
  }, [onDone]);

  const colors = ['#00f3ff', '#ff003c', '#39ff14', '#fcee0a', '#f472b6'];
  const pieces = Array.from({ length: 30 }, (_, i) => ({
    id: i,
    left: `${Math.random() * 100}%`,
    color: colors[i % colors.length],
    delay: `${Math.random() * 0.5}s`,
    spread: `${(Math.random() - 0.5) * 80}px`,
    size: `${4 + Math.random() * 4}px`,
  }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 30, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -20, scale: 0.9 }}
      className="fixed top-1/3 left-1/2 -translate-x-1/2 z-[200] pointer-events-none"
    >
      <div className="relative bg-[#0a0a1a]/95 backdrop-blur-2xl border border-[#00f3ff]/40 rounded-2xl px-10 py-6 text-center shadow-[0_0_60px_rgba(0,243,255,0.3)]">
        {/* Confetti */}
        {pieces.map(p => (
          <div
            key={p.id}
            className="confetti-piece rounded-sm"
            style={{
              left: p.left,
              top: '-10px',
              backgroundColor: p.color,
              width: p.size,
              height: p.size,
              animationDelay: p.delay,
              '--spread': p.spread,
            } as any}
          />
        ))}
        <p className="text-[#00f3ff] font-mono font-bold text-lg tracking-wider relative z-10">
          {message}
        </p>
        <p className="text-zinc-500 font-mono text-xs mt-1 relative z-10">
          Your data doesn't lie.
        </p>
      </div>
    </motion.div>
  );
}

// ── Main StreakDisplay Component ───────────────────────────────────
export default function StreakDisplay() {
  const { session } = useAuth();
  const [streaks, setStreaks] = useState<StreakData[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<string | null>(null);
  const prevStreaksRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    injectConfettiCSS();
  }, []);

  useEffect(() => {
    if (!session?.access_token) return;

    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/streaks`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const json = await res.json();
        if (!json.data) return;

        const newStreaks: StreakData[] = json.data;
        setStreaks(newStreaks);

        // Celebration check: compare with cached previous values
        for (const s of newStreaks) {
          const prev = prevStreaksRef.current.get(s.domain) ?? 0;
          if (s.current_streak > prev && prev > 0) {
            setCelebration(`${DOMAIN_ICONS[s.domain] ?? '🔥'} ${s.domain} streak: ${s.current_streak} days`);
            break; // Only one celebration at a time
          }
        }

        // Cache current values
        const map = new Map<string, number>();
        for (const s of newStreaks) map.set(s.domain, s.current_streak);
        prevStreaksRef.current = map;
      } catch {
        // Silently fail
      }
    })();
  }, [session?.access_token]);

  const todayStr = new Date().toISOString().split('T')[0];

  const getStatus = (s: StreakData): 'verified' | 'pending' | 'broken' => {
    if (s.last_verified_date === todayStr) return 'verified';
    if (s.current_streak > 0) return 'pending';
    return 'broken';
  };

  return (
    <>
      {/* Celebration Toast */}
      <AnimatePresence>
        {celebration && (
          <ConfettiToast message={celebration} onDone={() => setCelebration(null)} />
        )}
      </AnimatePresence>

      {/* Streak Cards */}
      <div className="space-y-3">
        <h3 className="font-mono text-[11px] text-[#00f3ff] uppercase tracking-[0.2em] mb-2 flex items-center gap-2">
          <Flame className="w-4 h-4" /> Data-Verified Streaks
        </h3>

        <div className="grid grid-cols-3 gap-2">
          {Object.keys(DOMAIN_ICONS).map(domain => {
            const s = streaks.find(x => x.domain === domain);
            const streak = s?.current_streak ?? 0;
            const longest = s?.longest_streak ?? 0;
            const status = s ? getStatus(s) : 'pending';
            const isExpanded = expanded === domain;
            const isPulsing = streak > 6;

            return (
              <div key={domain} className="flex flex-col">
                <button
                  onClick={() => setExpanded(isExpanded ? null : domain)}
                  className={`relative bg-[#0a0a1a] border transition-all p-3 text-center flex flex-col items-center gap-1 overflow-hidden ${
                    status === 'verified'
                      ? 'border-[#39ff14]/40 hover:border-[#39ff14]'
                      : status === 'broken'
                        ? 'border-[#ff003c]/40 hover:border-[#ff003c]'
                        : 'border-[#00f3ff]/20 hover:border-[#00f3ff]/50'
                  }`}
                  style={{ clipPath: 'polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)' }}
                >
                  {/* Domain Icon */}
                  <span className="text-xl">{DOMAIN_ICONS[domain]}</span>

                  {/* Streak Number */}
                  <div className="flex items-center gap-1">
                    <span className="text-2xl font-bold font-mono text-white tracking-tight">
                      {streak}
                    </span>
                    {isPulsing && (
                      <Flame className="w-4 h-4 text-amber-400 animate-pulse" />
                    )}
                  </div>
                  <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest">days</span>

                  {/* Best */}
                  <span className="text-[9px] font-mono text-zinc-600">
                    Best: {longest}
                  </span>

                  {/* Status indicator */}
                  <div className="mt-1">
                    {status === 'verified' && <CheckCircle2 className="w-3.5 h-3.5 text-[#39ff14]" />}
                    {status === 'pending' && <Clock className="w-3.5 h-3.5 text-amber-400" />}
                    {status === 'broken' && <XCircle className="w-3.5 h-3.5 text-[#ff003c]" />}
                  </div>

                  {/* Expand chevron */}
                  <div className="absolute bottom-1 right-1">
                    {isExpanded
                      ? <ChevronUp className="w-3 h-3 text-zinc-600" />
                      : <ChevronDown className="w-3 h-3 text-zinc-600" />}
                  </div>
                </button>

                {/* Expanded Evidence Panel */}
                <AnimatePresence>
                  {isExpanded && s && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden bg-[#050510] border border-t-0 border-[#00f3ff]/10 px-2 py-2"
                    >
                      {/* Break reason */}
                      {streak === 0 && s.break_reason && (
                        <p className="text-[10px] font-mono text-amber-400 mb-2 leading-relaxed">
                          {s.break_reason}
                        </p>
                      )}

                      {/* Evidence IDs */}
                      {s.evidence_memory_ids.length > 0 ? (
                        <div>
                          <p className="text-[9px] font-mono text-zinc-500 uppercase tracking-widest mb-1">
                            Verified by:
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {s.evidence_memory_ids.slice(0, 5).map(id => (
                              <span
                                key={id}
                                className="text-[9px] font-mono px-1.5 py-0.5 bg-[#00f3ff]/10 text-[#00f3ff] rounded border border-[#00f3ff]/20 cursor-pointer hover:bg-[#00f3ff]/20 transition-colors"
                                title={id}
                              >
                                [{id.slice(0, 12)}]
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p className="text-[9px] font-mono text-zinc-600 italic">
                          No evidence yet.
                        </p>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
