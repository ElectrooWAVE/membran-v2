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

  const colors = ['#00F5E4', '#9B5CFF', '#39FF6F', '#FFB347', '#4D9FFF'];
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
      <div style={{
        position: 'relative',
        background: 'rgba(10,11,18,0.95)',
        backdropFilter: 'blur(24px)',
        border: '1px solid rgba(0,245,228,0.4)',
        borderRadius: '12px',
        padding: '24px 40px',
        textAlign: 'center',
        boxShadow: '0 0 60px rgba(0,245,228,0.2)',
      }}>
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
        <p style={{ color: 'var(--rc-neon-cyan)', fontFamily: 'var(--rc-font-display)', fontWeight: 700, fontSize: '18px', letterSpacing: '0.05em', position: 'relative', zIndex: 10 }}>
          {message}
        </p>
        <p style={{ color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', fontSize: '12px', marginTop: '4px', position: 'relative', zIndex: 10 }}>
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

        for (const s of newStreaks) {
          const prev = prevStreaksRef.current.get(s.domain) ?? 0;
          if (s.current_streak > prev && prev > 0) {
            setCelebration(`${DOMAIN_ICONS[s.domain] ?? '🔥'} ${s.domain} streak: ${s.current_streak} days`);
            break;
          }
        }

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
      <AnimatePresence>
        {celebration && (
          <ConfettiToast message={celebration} onDone={() => setCelebration(null)} />
        )}
      </AnimatePresence>

      <div className="space-y-3">
        <h3 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--rc-text-accent)', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '8px' }}>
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
                  className="relative transition-all p-3 text-center flex flex-col items-center gap-1 overflow-hidden"
                  style={{
                    background: 'var(--rc-bg-surface)',
                    borderRadius: '6px',
                    border: `1px solid ${status === 'verified' ? 'rgba(57,255,111,0.3)' : status === 'broken' ? 'rgba(255,69,103,0.3)' : 'var(--rc-border-subtle)'}`,
                    cursor: 'pointer',
                  }}
                >
                  <span className="text-xl">{DOMAIN_ICONS[domain]}</span>

                  <div className="flex items-center gap-1">
                    <span style={{ fontSize: '24px', fontWeight: 700, fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-primary)', letterSpacing: '-0.02em' }}>
                      {streak}
                    </span>
                    {isPulsing && (
                      <Flame className="w-4 h-4 animate-pulse" style={{ color: 'var(--rc-neon-amber)' }} />
                    )}
                  </div>
                  <span style={{ fontSize: '9px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', letterSpacing: '0.15em', textTransform: 'uppercase' }}>days</span>

                  <span style={{ fontSize: '9px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)' }}>
                    Best: {longest}
                  </span>

                  <div className="mt-1">
                    {status === 'verified' && <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--rc-neon-green)' }} />}
                    {status === 'pending' && <Clock className="w-3.5 h-3.5" style={{ color: 'var(--rc-neon-amber)' }} />}
                    {status === 'broken' && <XCircle className="w-3.5 h-3.5" style={{ color: 'var(--rc-neon-red)' }} />}
                  </div>

                  <div className="absolute bottom-1 right-1">
                    {isExpanded
                      ? <ChevronUp className="w-3 h-3" style={{ color: 'var(--rc-text-tertiary)' }} />
                      : <ChevronDown className="w-3 h-3" style={{ color: 'var(--rc-text-tertiary)' }} />}
                  </div>
                </button>

                <AnimatePresence>
                  {isExpanded && s && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden px-2 py-2"
                      style={{ background: 'var(--rc-bg-deep)', border: '1px solid var(--rc-border-subtle)', borderTop: 'none', borderRadius: '0 0 6px 6px' }}
                    >
                      {streak === 0 && s.break_reason && (
                        <p style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-neon-amber)', marginBottom: '8px', lineHeight: 1.5 }}>
                          {s.break_reason}
                        </p>
                      )}

                      {s.evidence_memory_ids.length > 0 ? (
                        <div>
                          <p style={{ fontSize: '9px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: '4px' }}>
                            Verified by:
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {s.evidence_memory_ids.slice(0, 5).map(id => (
                              <span
                                key={id}
                                className="mem-badge cursor-pointer"
                                title={id}
                              >
                                [{id.slice(0, 12)}]
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <p style={{ fontSize: '9px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', fontStyle: 'italic' }}>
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
