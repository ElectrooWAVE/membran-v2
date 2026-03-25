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
  
  // Base month navigation state
  const [currentDate, setCurrentDate] = useState(new Date());
  
  // Data points
  const [scores, setScores] = useState<DayScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Side panel state
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [dayDetail, setDayDetail] = useState<DayDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Derived calendar info
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth(); // 0-indexed
  
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = new Date(year, month, 1).getDay(); // 0 = Sunday, 1 = Monday
  // Convert Sunday=0 to Monday=0 for grid (Mon-Sun headers)
  const startingEmptyCells = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1; 

  const todayStr = new Date().toISOString().split('T')[0];

  useEffect(() => {
    async function fetchScores() {
      if (!session?.access_token) return;
      setLoading(true);
      setError(null);
      try {
        const y = currentDate.getFullYear();
        const m = currentDate.getMonth() + 1; // API expects 1-12
        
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
      // For now we can navigate to the graph or chat, or just fire a push to chat API
      await apiFetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`
        },
        body: JSON.stringify({ message: prompt })
      });
      // Close panel after sending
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

  const getColorClass = (color?: DayColor) => {
    switch (color) {
      case 'green': return 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400';
      case 'amber': return 'bg-amber-500/20 border-amber-500/50 text-amber-400';
      case 'red':   return 'bg-rose-500/20 border-rose-500/50 text-rose-400';
      case 'gray':  return 'bg-zinc-800/50 border-zinc-700/50 text-zinc-500';
      default:      return 'bg-zinc-900 border-zinc-800 text-zinc-600';
    }
  };

  const getGoalStatusIcon = (reflection: string | null) => {
    if (!reflection) return <CircleDashed className="w-4 h-4 text-zinc-500" />;
    const r = reflection.toLowerCase();
    if (r.includes('action: yes')) return <CheckCircle2 className="w-5 h-5 text-emerald-400" />;
    if (r.includes('action: partial')) return <Activity className="w-5 h-5 text-amber-400" />;
    if (r.includes('action: no')) return <X className="w-5 h-5 text-rose-400" />;
    return <CircleDashed className="w-4 h-4 text-zinc-500" />;
  };

  const validScores = scores.filter(s => s.score > 0);
  const avgScore = validScores.length ? validScores.reduce((acc, s) => acc + s.score, 0) / validScores.length : 0;
  const bestDay = validScores.length ? validScores.reduce((prev, current) => (prev.score > current.score) ? prev : current) : null;
  const worstDay = validScores.length ? validScores.reduce((prev, current) => (prev.score < current.score) ? prev : current) : null;

  return (
    <div className="relative w-full h-full flex flex-col pt-4">
      {/* ── HEADER ── */}
      <div className="flex items-center justify-between mb-6 px-4">
        <h2 className="font-mono text-xl text-white flex items-center gap-2">
          <Activity className="w-5 h-5 text-emerald-400" />
          Neural Heat Map
        </h2>
        <div className="flex items-center gap-4 bg-zinc-900/50 p-1 rounded-lg border border-white/5">
          <button onClick={prevMonth} className="p-2 hover:bg-white/5 rounded text-zinc-400 hover:text-white transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="font-mono text-sm tracking-wider w-32 text-center">
            {currentDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
          </span>
          <button onClick={nextMonth} className="p-2 hover:bg-white/5 rounded text-zinc-400 hover:text-white transition-colors">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* ── CALENDAR GRID ── */}
      <div className="flex-1 overflow-y-auto px-4 pb-20 no-scrollbar">
        {error ? (
          <div className="flex flex-col items-center justify-center p-8 bg-rose-500/10 border border-rose-500/20 rounded-xl">
            <p className="text-rose-400 font-mono mb-4 text-center">{error}</p>
            <button 
              onClick={() => setCurrentDate(new Date())} 
              className="px-4 py-2 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 rounded font-mono text-sm transition-colors"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <div className="grid border border-white/5 rounded-xl overflow-hidden bg-black/40 backdrop-blur-xl">
            {/* Headers */}
            <div className="grid grid-cols-7 border-b border-white/5 bg-white/5">
              {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map(d => (
                <div key={d} className="py-3 text-center text-xs font-mono tracking-widest text-zinc-500 font-medium">
                  {d}
                </div>
              ))}
            </div>

            {/* Days Matrix */}
            <div className="grid grid-cols-7 auto-rows-[100px] sm:auto-rows-[120px]">
              {loading ? (
                // Skeleton
                Array.from({ length: 35 }).map((_, i) => (
                  <div key={i} className="border-r border-b border-white/5 bg-zinc-900/50 animate-pulse" />
                ))
              ) : (
                <>
                  {/* Empty Start Cells */}
                  {Array.from({ length: startingEmptyCells }).map((_, i) => (
                    <div key={`empty-${i}`} className="border-r border-b border-white/5 bg-black/20" />
                  ))}

                  {/* Day Cells */}
                  {Array.from({ length: daysInMonth }).map((_, i) => {
                    const d = i + 1;
                    const cellDateStr = `${year}-${(month + 1).toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
                    const isToday = cellDateStr === todayStr;
                    const isFuture = cellDateStr > todayStr;
                    
                    const scoreData = getScoreData(d);
                    const cellColor = isFuture ? undefined : (scoreData?.color || 'gray');
                    
                    return (
                      <div 
                        key={d} 
                        onClick={() => !isFuture && setSelectedDate(cellDateStr)}
                        title={scoreData ? `Score: ${scoreData.score}% — ${scoreData.goalsCompleted} goals done, ${Math.round(scoreData.screenHours*10)/10}h screen time` : undefined}
                        className={`
                          relative p-2 border-r border-b border-white/5 transition-all
                          ${isFuture ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer hover:bg-white/5'}
                          ${isToday ? 'ring-2 ring-emerald-500 ring-inset z-10' : ''}
                          ${getColorClass(cellColor)}
                          backdrop-blur-md
                        `}
                      >
                        <div className="flex justify-between items-start">
                          <span className={`font-mono text-xs sm:text-sm ${isToday ? 'font-bold' : ''}`}>
                            {d}
                          </span>
                        </div>
                        
                        {scoreData && (
                          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center opacity-80 group-hover:opacity-100 transition-opacity">
                            <span className="font-mono text-2xl sm:text-3xl font-bold tracking-tighter">
                              {scoreData.score}
                            </span>
                          </div>
                        )}
                        {/* Scanlines effect inside cell */}
                        <div className="absolute inset-0 pointer-events-none opacity-10 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0IiBoZWlnaHQ9IjQiPjxyZWN0IHdpZHRoPSI0IiBoZWlnaHQ9IjEiIGZpbGw9IiNmZmZiIi8+PC9zdmc+')] mix-blend-overlay" />
                      </div>
                    );
                  })}

                  {/* Empty End Cells calculated to pad the last row */}
                  {Array.from({ length: (7 - ((startingEmptyCells + daysInMonth) % 7)) % 7 }).map((_, i) => (
                    <div key={`empty-end-${i}`} className="border-r border-b border-white/5 bg-black/20" />
                  ))}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── SUMMARY STATS ── */}
      <div className="px-4 pb-4">
        <div className="bg-zinc-900/50 border border-white/5 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col gap-1 text-center sm:text-left">
            <span className="font-mono text-zinc-400 text-xs tracking-widest uppercase">
              {currentDate.toLocaleString('default', { month: 'long' })} Overview
            </span>
            <div className="flex items-center gap-3 font-mono text-sm">
              {bestDay && (
                <span className="text-emerald-400">Best: {bestDay.date} ({bestDay.score}%)</span>
              )}
              {bestDay && worstDay && <span className="text-zinc-600">|</span>}
              {worstDay && (
                <span className="text-rose-400">Worst: {worstDay.date} ({worstDay.score}%)</span>
              )}
              {!bestDay && <span className="text-zinc-500">No score data yet.</span>}
            </div>
          </div>
          
          <div className="flex-1 max-w-[200px] w-full flex flex-col gap-1">
            <div className="flex justify-between font-mono text-xs text-zinc-400">
              <span>Avg Score</span>
              <span className="text-white">{Math.round(avgScore)}%</span>
            </div>
            <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
              <div 
                className="h-full bg-emerald-500 rounded-full transition-all duration-1000"
                style={{ width: `${avgScore}%` }}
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
            className="absolute top-0 right-0 w-full sm:w-96 h-full bg-black/90 backdrop-blur-2xl border-l border-white/10 shadow-2xl z-50 flex flex-col"
          >
            {/* Panel Header */}
            <div className="p-4 border-b border-white/10 flex items-center justify-between bg-zinc-900/50">
              <div className="flex items-center gap-3">
                <div className={`w-3 h-3 rounded-full ${getColorClass(scores.find(s=>s.date===selectedDate)?.color).split(' ')[0]}`} />
                <h3 className="font-mono text-lg text-white font-bold">{selectedDate}</h3>
              </div>
              <button 
                onClick={() => setSelectedDate(null)}
                className="p-2 hover:bg-white/10 rounded-full text-zinc-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Panel Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-8 no-scrollbar">
              {detailLoading ? (
                <div className="space-y-4 animate-pulse">
                  <div className="h-4 bg-zinc-800 rounded w-1/3" />
                  <div className="h-20 bg-zinc-800/50 rounded" />
                  <div className="h-20 bg-zinc-800/50 rounded" />
                </div>
              ) : dayDetail ? (
                <>
                  {/* Evening Outcome & Goals */}
                  <section>
                    <div className="flex items-center gap-2 mb-4">
                      {getGoalStatusIcon(dayDetail.eveningReflection)}
                      <h4 className="font-mono text-sm text-zinc-400 uppercase tracking-widest">Ritual Outcome</h4>
                    </div>
                    {dayDetail.morningGoals.length > 0 ? (
                      <div className="space-y-2 bg-white/5 p-4 rounded-xl border border-white/5">
                        {dayDetail.morningGoals.map((g, i) => (
                          <div key={i} className="flex gap-3 text-sm font-mono text-zinc-300 items-start">
                            <span className="text-emerald-500 mt-0.5 opacity-50">#</span>
                            <p>{g}</p>
                          </div>
                        ))}
                        <div className="mt-4 pt-4 border-t border-white/5 text-xs font-mono text-emerald-400/80">
                          {dayDetail.eveningReflection || 'No reflection recorded.'}
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm font-mono text-zinc-500 italic">No morning goals planned.</p>
                    )}
                  </section>

                  {/* Screen Time Apps */}
                  <section>
                    <h4 className="font-mono text-sm text-zinc-400 uppercase tracking-widest mb-4">Top Distractions</h4>
                    {dayDetail.topApps.length > 0 ? (
                      <div className="space-y-4">
                        {dayDetail.topApps.map((app, i) => (
                          <div key={i} className="space-y-1">
                            <div className="flex justify-between text-xs font-mono">
                              <span className="text-zinc-300 truncate pr-4">{app.name}</span>
                              <span className="text-amber-400 font-bold">{app.minutes}m</span>
                            </div>
                            <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                              <div 
                                className="h-full bg-amber-500/80 rounded-full" 
                                style={{ width: `${Math.min(100, (app.minutes / 180) * 100)}%` }} // Relative to 3 hrs max
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm font-mono text-zinc-500 italic">No major screen time tracked.</p>
                    )}
                  </section>

                  {/* Prompt AI Button */}
                  <section className="pt-4">
                    <button 
                      onClick={handleAskAI}
                      className="w-full relative group overflow-hidden bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-mono py-4 rounded-xl border border-emerald-500/30 transition-all flex items-center justify-center gap-2"
                    >
                      <BrainCircuit className="w-5 h-5 group-hover:scale-110 transition-transform" />
                      <span>Ask AI about this day</span>
                      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-emerald-400/10 to-transparent -translate-x-[100%] group-hover:animate-shimmer" />
                    </button>
                    <p className="text-center text-[10px] text-zinc-600 font-mono mt-3 uppercase tracking-widest">
                      Analyzes behavior & goals via MemBrain
                    </p>
                  </section>
                </>
              ) : (
                <div className="text-center text-zinc-500 font-mono text-sm py-8">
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
