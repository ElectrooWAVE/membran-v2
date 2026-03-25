import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, X, BrainCircuit, Activity, CheckCircle2, CircleDashed } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';

// --- Types ---
type DayColor = 'green' | 'amber' | 'red' | 'gray';

interface DayScore {
  date: string;       // YYYY-MM-DD
  score: number;
  color: DayColor;
  goalsCompleted: number;
  screenHours: number;
  source: string;
}

interface DayDetail {
  date: string;
  morningGoals: string[];
  eveningReflection: string | null;
  topApps: { name: string; minutes: number }[];
}

export function HeatMapCalendar() {
  const { session } = useAuth();
  
  const [currentDate, setCurrentDate] = useState(new Date());
  const [scores, setScores] = useState<DayScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayDetail, setDayDetail] = useState<DayDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const startingEmptyCells = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1; 
  const todayStr = new Date().toISOString().split('T')[0];

  useEffect(() => {
    async function fetchScores() {
      if (!session?.access_token) return;
      setLoading(true);
      setError(null);
      try {
        const y = currentDate.getFullYear();
        const m = currentDate.getMonth() + 1;
        const res = await apiFetch(`/api/heatmap?year=${y}&month=${m}`, {
          headers: { Authorization: `Bearer ${session.access_token}` }
        });
        if (res.error) throw new Error(res.error);
        setScores(res.data || []);
      } catch (err: any) {
        setError(err.message || 'Calendar data unavailable — check connection');
      } finally {
        setLoading(false);
      }
    }
    fetchScores();
  }, [currentDate, session?.access_token]);

  useEffect(() => {
    async function fetchDetail() {
      if (!selectedDate || !session?.access_token) {
        setDayDetail(null);
        return;
      }
      setDetailLoading(true);
      try {
        const res = await apiFetch(`/api/heatmap/day/${selectedDate}`, {
          headers: { Authorization: `Bearer ${session.access_token}` }
        });
        if (!res.error) {
          setDayDetail(res);
        }
      } catch (err: any) {
        console.error('Failed to load day detail:', err);
      } finally {
        setDetailLoading(false);
      }
    }
    fetchDetail();
  }, [selectedDate, session?.access_token]);

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const handleAskAI = async () => {
    if (!selectedDate) return;
    try {
      const prompt = `Analyze my ${selectedDate} from my behavioral graph`;
      await apiFetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ message: prompt })
      });
      setSelectedDate(null);
      alert('Analysis request sent to MemBrain!');
    } catch (err) {
      console.error('AI request failed:', err);
    }
  };

  const getScoreData = (d: number): DayScore | undefined => {
    const dStr = `${year}-${(month + 1).toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
    return scores.find(s => s.date === dStr);
  };

  const getCellStyles = (color?: DayColor): React.CSSProperties => {
    switch (color) {
      case 'green': return { background: 'rgba(57,255,111,0.1)', borderColor: 'rgba(57,255,111,0.3)', color: '#39FF6F' };
      case 'amber': return { background: 'rgba(255,179,71,0.1)', borderColor: 'rgba(255,179,71,0.3)', color: '#FFB347' };
      case 'red':   return { background: 'rgba(255,69,103,0.1)', borderColor: 'rgba(255,69,103,0.3)', color: '#FF4567' };
      case 'gray':  return { background: 'var(--rc-bg-surface)', borderColor: 'var(--rc-border-subtle)', color: 'var(--rc-text-tertiary)' };
      default:      return { background: 'var(--rc-bg-deep)', borderColor: 'var(--rc-border-subtle)', color: 'var(--rc-text-tertiary)' };
    }
  };

  const getGoalStatusIcon = (reflection: string | null) => {
    if (!reflection) return <CircleDashed className="w-4 h-4" style={{ color: 'var(--rc-text-tertiary)' }} />;
    const r = reflection.toLowerCase();
    if (r.includes('action: yes')) return <CheckCircle2 className="w-5 h-5" style={{ color: 'var(--rc-neon-green)' }} />;
    if (r.includes('action: partial')) return <Activity className="w-5 h-5" style={{ color: 'var(--rc-neon-amber)' }} />;
    if (r.includes('action: no')) return <X className="w-5 h-5" style={{ color: 'var(--rc-neon-red)' }} />;
    return <CircleDashed className="w-4 h-4" style={{ color: 'var(--rc-text-tertiary)' }} />;
  };

  const validScores = scores.filter(s => s.score > 0);
  const avgScore = validScores.length ? validScores.reduce((acc, s) => acc + s.score, 0) / validScores.length : 0;
  const bestDay = validScores.length ? validScores.reduce((prev, current) => (prev.score > current.score) ? prev : current) : null;
  const worstDay = validScores.length ? validScores.reduce((prev, current) => (prev.score < current.score) ? prev : current) : null;

  return (
    <div className="relative w-full h-full flex flex-col pt-4">
      {/* ── HEADER ── */}
      <div className="flex items-center justify-between mb-6 px-4">
        <h2 className="flex items-center gap-2" style={{ fontFamily: 'var(--rc-font-display)', fontSize: '16px', fontWeight: 600, color: 'var(--rc-text-primary)' }}>
          <Activity className="w-5 h-5" style={{ color: 'var(--rc-neon-green)' }} />
          Neural Heat Map
        </h2>
        <div className="flex items-center gap-4" style={{ background: 'var(--rc-bg-surface)', padding: '4px', borderRadius: '6px', border: '1px solid var(--rc-border-subtle)' }}>
          <button onClick={prevMonth} className="p-2 rounded transition-colors" style={{ color: 'var(--rc-text-secondary)', background: 'none', border: 'none', cursor: 'pointer' }}>
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '13px', letterSpacing: '0.08em', width: '128px', textAlign: 'center', color: 'var(--rc-text-primary)' }}>
            {currentDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
          </span>
          <button onClick={nextMonth} className="p-2 rounded transition-colors" style={{ color: 'var(--rc-text-secondary)', background: 'none', border: 'none', cursor: 'pointer' }}>
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ── CALENDAR GRID ── */}
      <div className="flex-1 overflow-y-auto px-4 pb-20" style={{ scrollbarWidth: 'none' }}>
        {error ? (
          <div className="flex flex-col items-center justify-center p-8" style={{ background: 'rgba(255,69,103,0.08)', border: '1px solid rgba(255,69,103,0.2)', borderRadius: '8px' }}>
            <p style={{ color: 'var(--rc-neon-red)', fontFamily: 'var(--rc-font-display)', marginBottom: '16px', textAlign: 'center', fontSize: '13px' }}>{error}</p>
            <button 
              onClick={() => setCurrentDate(new Date())} 
              className="cyber-btn px-4 py-2"
              style={{ fontSize: '12px' }}
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <div className="grid" style={{ border: '1px solid var(--rc-border-subtle)', borderRadius: '8px', overflow: 'hidden', background: 'var(--rc-bg-deep)' }}>
            {/* Headers */}
            <div className="grid grid-cols-7" style={{ borderBottom: '1px solid var(--rc-border-subtle)', background: 'var(--rc-bg-surface)' }}>
              {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map(d => (
                <div key={d} className="py-3 text-center" style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', letterSpacing: '0.15em', color: 'var(--rc-text-tertiary)', fontWeight: 500 }}>
                  {d}
                </div>
              ))}
            </div>

            {/* Days Matrix */}
            <div className="grid grid-cols-7 auto-rows-[100px] sm:auto-rows-[120px]">
              {loading ? (
                Array.from({ length: 35 }).map((_, i) => (
                  <div key={i} className="animate-pulse" style={{ borderRight: '1px solid var(--rc-border-subtle)', borderBottom: '1px solid var(--rc-border-subtle)', background: 'var(--rc-bg-surface)' }} />
                ))
              ) : (
                <>
                  {Array.from({ length: startingEmptyCells }).map((_, i) => (
                    <div key={`empty-${i}`} style={{ borderRight: '1px solid var(--rc-border-subtle)', borderBottom: '1px solid var(--rc-border-subtle)', background: 'var(--rc-bg-deep)' }} />
                  ))}

                  {Array.from({ length: daysInMonth }).map((_, i) => {
                    const d = i + 1;
                    const cellDateStr = `${year}-${(month + 1).toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
                    const isToday = cellDateStr === todayStr;
                    const isFuture = cellDateStr > todayStr;
                    const scoreData = getScoreData(d);
                    const cellColor = isFuture ? undefined : (scoreData?.color || 'gray');
                    const cellStyles = getCellStyles(cellColor);
                    
                    return (
                      <div 
                        key={d} 
                        onClick={() => !isFuture && setSelectedDate(cellDateStr)}
                        title={scoreData ? `Score: ${scoreData.score}% — ${scoreData.goalsCompleted} goals done, ${Math.round(scoreData.screenHours*10)/10}h screen time` : undefined}
                        className="relative p-2 transition-all"
                        style={{
                          ...cellStyles,
                          borderRight: '1px solid var(--rc-border-subtle)',
                          borderBottom: '1px solid var(--rc-border-subtle)',
                          opacity: isFuture ? 0.3 : 1,
                          cursor: isFuture ? 'not-allowed' : 'pointer',
                          ...(isToday ? { boxShadow: 'inset 0 0 0 2px var(--rc-neon-cyan)', zIndex: 10 } : {}),
                        }}
                      >
                        <div className="flex justify-between items-start">
                          <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '12px', fontWeight: isToday ? 700 : 400 }}>
                            {d}
                          </span>
                        </div>
                        
                        {scoreData && (
                          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center opacity-80">
                            <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '24px', fontWeight: 700, letterSpacing: '-0.02em' }}>
                              {scoreData.score}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {Array.from({ length: (7 - ((startingEmptyCells + daysInMonth) % 7)) % 7 }).map((_, i) => (
                    <div key={`empty-end-${i}`} style={{ borderRight: '1px solid var(--rc-border-subtle)', borderBottom: '1px solid var(--rc-border-subtle)', background: 'var(--rc-bg-deep)' }} />
                  ))}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── SUMMARY STATS ── */}
      <div className="px-4 pb-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4" style={{ background: 'var(--rc-bg-surface)', border: '1px solid var(--rc-border-subtle)', borderRadius: '8px' }}>
          <div className="flex flex-col gap-1 text-center sm:text-left">
            <span style={{ fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', fontSize: '10px', letterSpacing: '0.15em', textTransform: 'uppercase' }}>
              {currentDate.toLocaleString('default', { month: 'long' })} Overview
            </span>
            <div className="flex items-center gap-3" style={{ fontFamily: 'var(--rc-font-display)', fontSize: '12px' }}>
              {bestDay && (
                <span style={{ color: 'var(--rc-neon-green)' }}>Best: {bestDay.date} ({bestDay.score}%)</span>
              )}
              {bestDay && worstDay && <span style={{ color: 'var(--rc-text-tertiary)' }}>|</span>}
              {worstDay && (
                <span style={{ color: 'var(--rc-neon-red)' }}>Worst: {worstDay.date} ({worstDay.score}%)</span>
              )}
              {!bestDay && <span style={{ color: 'var(--rc-text-tertiary)' }}>No score data yet.</span>}
            </div>
          </div>
          
          <div className="flex-1 max-w-[200px] w-full flex flex-col gap-1">
            <div className="flex justify-between" style={{ fontFamily: 'var(--rc-font-display)', fontSize: '11px', color: 'var(--rc-text-tertiary)' }}>
              <span>Avg Score</span>
              <span style={{ color: 'var(--rc-text-primary)' }}>{Math.round(avgScore)}%</span>
            </div>
            <div className="h-2 w-full rounded-full overflow-hidden" style={{ background: 'var(--rc-bg-deep)' }}>
              <div 
                className="h-full rounded-full transition-all duration-1000"
                style={{ width: `${avgScore}%`, background: 'var(--rc-neon-cyan)' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ── SIDE PANEL (Day Detail) ── */}
      <AnimatePresence>
        {selectedDate && (
          <motion.div
            initial={{ x: '100%', opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="absolute top-0 right-0 w-full sm:w-96 h-full flex flex-col z-50"
            style={{
              background: 'rgba(5,5,8,0.95)',
              backdropFilter: 'blur(24px)',
              borderLeft: '1px solid var(--rc-border-mid)',
              boxShadow: '-8px 0 32px rgba(0,0,0,0.5)',
            }}
          >
            {/* Panel Header */}
            <div className="p-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--rc-border-subtle)', background: 'var(--rc-bg-surface)' }}>
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full" style={getCellStyles(scores.find(s=>s.date===selectedDate)?.color)} />
                <h3 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '16px', fontWeight: 700, color: 'var(--rc-text-primary)' }}>{selectedDate}</h3>
              </div>
              <button 
                onClick={() => setSelectedDate(null)}
                className="p-2 rounded-full transition-colors"
                style={{ color: 'var(--rc-text-secondary)', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Panel Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-8 custom-scrollbar">
              {detailLoading ? (
                <div className="space-y-4 animate-pulse">
                  <div className="h-4 rounded w-1/3" style={{ background: 'var(--rc-bg-surface)' }} />
                  <div className="h-20 rounded" style={{ background: 'var(--rc-bg-surface)' }} />
                  <div className="h-20 rounded" style={{ background: 'var(--rc-bg-surface)' }} />
                </div>
              ) : dayDetail ? (
                <>
                  <section>
                    <div className="flex items-center gap-2 mb-4">
                      {getGoalStatusIcon(dayDetail.eveningReflection)}
                      <h4 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '10px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--rc-text-tertiary)' }}>Ritual Outcome</h4>
                    </div>
                    {dayDetail.morningGoals.length > 0 ? (
                      <div className="space-y-2 p-4" style={{ background: 'var(--rc-bg-surface)', borderRadius: '8px', border: '1px solid var(--rc-border-subtle)' }}>
                        {dayDetail.morningGoals.map((g, i) => (
                          <div key={i} className="flex gap-3 items-start" style={{ fontSize: '13px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-secondary)' }}>
                            <span style={{ color: 'var(--rc-neon-cyan)', marginTop: '2px', opacity: 0.5 }}>#</span>
                            <p>{g}</p>
                          </div>
                        ))}
                        <div className="mt-4 pt-4" style={{ borderTop: '1px solid var(--rc-border-subtle)', fontSize: '12px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-neon-green)', opacity: 0.8 }}>
                          {dayDetail.eveningReflection || 'No reflection recorded.'}
                        </div>
                      </div>
                    ) : (
                      <p style={{ fontSize: '13px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', fontStyle: 'italic' }}>No morning goals planned.</p>
                    )}
                  </section>

                  <section>
                    <h4 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '10px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--rc-text-tertiary)', marginBottom: '16px' }}>Top Distractions</h4>
                    {dayDetail.topApps.length > 0 ? (
                      <div className="space-y-4">
                        {dayDetail.topApps.map((app, i) => (
                          <div key={i} className="space-y-1">
                            <div className="flex justify-between" style={{ fontSize: '11px', fontFamily: 'var(--rc-font-display)' }}>
                              <span className="truncate pr-4" style={{ color: 'var(--rc-text-secondary)' }}>{app.name}</span>
                              <span style={{ color: 'var(--rc-neon-amber)', fontWeight: 700 }}>{app.minutes}m</span>
                            </div>
                            <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'var(--rc-bg-deep)' }}>
                              <div 
                                className="h-full rounded-full" 
                                style={{ width: `${Math.min(100, (app.minutes / 180) * 100)}%`, background: 'var(--rc-neon-amber)', opacity: 0.8 }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p style={{ fontSize: '13px', fontFamily: 'var(--rc-font-display)', color: 'var(--rc-text-tertiary)', fontStyle: 'italic' }}>No major screen time tracked.</p>
                    )}
                  </section>

                  <section className="pt-4">
                    <button 
                      onClick={handleAskAI}
                      className="w-full group overflow-hidden py-4 flex items-center justify-center gap-2 transition-all"
                      style={{
                        background: 'rgba(0,245,228,0.08)',
                        color: 'var(--rc-neon-cyan)',
                        fontFamily: 'var(--rc-font-display)',
                        fontSize: '12px',
                        letterSpacing: '0.1em',
                        textTransform: 'uppercase',
                        borderRadius: '8px',
                        border: '1px solid rgba(0,245,228,0.3)',
                        cursor: 'pointer',
                      }}
                    >
                      <BrainCircuit className="w-5 h-5 group-hover:scale-110 transition-transform" />
                      <span>Ask AI about this day</span>
                    </button>
                    <p style={{ textAlign: 'center', fontSize: '10px', color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', marginTop: '12px', letterSpacing: '0.15em', textTransform: 'uppercase' }}>
                      Analyzes behavior & goals via MemBrain
                    </p>
                  </section>
                </>
              ) : (
                <div style={{ textAlign: 'center', color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', fontSize: '13px', padding: '32px 0' }}>
                  No detailed data available for this date.
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
