import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { enqueueItem } from '../lib/offlineQueue';
import { syncOfflineQueue } from '../lib/syncManager';
import NotificationPrompt from '../components/NotificationPrompt';
import RealityReport from '../components/RealityReport';
import DailyRitual from '../components/DailyRitual';
import StreakDisplay from '../components/StreakDisplay';
import RealityScoreCard from '../components/RealityScoreCard';
import { HeatMapCalendar } from '../components/HeatMapCalendar';
import GraphVisualizer, { type GraphData } from '../components/GraphVisualizer';
import AnimatedBackground from '../components/AnimatedBackground';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Target,
  Loader2,
  LogOut,
  Wifi,
  WifiOff,
  BarChart2,
  FileText,
  Activity,
  CheckCircle2,
  XCircle,
  Clock,
  Calendar
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL;
const DOMAINS = ['fitness', 'study', 'work', 'sleep', 'nutrition', 'social'] as const;

interface Goal {
  id: string;
  user_id: string;
  content: string;
  domain: string;
  week_tag: string;
  status: 'pending' | 'completed' | 'missed';
  membrain_memory_id?: string;
  created_at: string;
}

function getWeekTag(): string {
  const now = new Date();
  const year = now.getFullYear();
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `week.${year}-W${String(weekNo).padStart(2, '0')}`;
}

export default function Dashboard() {
  const { user, signOut, session } = useAuth();
  const navigate = useNavigate();
  
  const [goals, setGoals] = useState<Goal[]>([]);
  const [graphData, setGraphData] = useState<GraphData>({ nodes: [], edges: [] });
  const [content, setContent] = useState('');
  const [domain, setDomain] = useState<string>(DOMAINS[0]);
  const [submitting, setSubmitting] = useState(false);
  
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [online, setOnline] = useState(navigator.onLine);
  
  const [activeTab, setActiveTab] = useState<'goals' | 'report' | 'simulator' | 'calendar'>('goals');

  const weekTag = getWeekTag();
  const token = session?.access_token ?? '';

  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      syncOfflineQueue(token).then(() => fetchDashboardData());
    };
    const goOffline = () => {
      setOnline(false);
      toast('You are offline. Interactions will queue.', { icon: '📡' });
    };

    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [token]);

  const fetchDashboardData = useCallback(async () => {
    if (!token) return;
    try {
      const p1 = fetch(`${API_URL}/api/goals?week=${weekTag}`, { headers: { Authorization: `Bearer ${token}` } });
      const p2 = fetch(`${API_URL}/api/graph?week=${weekTag}`, { headers: { Authorization: `Bearer ${token}` } });
      const [r1, r2] = await Promise.all([p1, p2]);
      
      if (r1.ok) {
        const j1 = await r1.json();
        if (j1.data) setGoals(j1.data);
      }
      if (r2.ok) {
        const j2 = await r2.json();
        if (j2.data) setGraphData(j2.data);
      }
    } catch {
      if (!online) {
        const { data } = await supabase.from('goals').select('*').eq('week_tag', weekTag).order('created_at', { ascending: false });
        if (data) setGoals(data);
      }
    } finally {
      setLoadingInitial(false);
    }
  }, [weekTag, token, online]);

  useEffect(() => {
    fetchDashboardData();
    const interval = setInterval(fetchDashboardData, 30000);
    return () => clearInterval(interval);
  }, [fetchDashboardData]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('schema-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'goals', filter: `user_id=eq.${user.id}` }, () => {
        fetchDashboardData();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, fetchDashboardData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    setSubmitting(true);
    const optimisticGoal: Goal = {
      id: crypto.randomUUID(),
      user_id: user?.id ?? '',
      content: content.trim(),
      domain,
      week_tag: weekTag,
      status: 'pending',
      created_at: new Date().toISOString(),
    };
    
    setGoals((prev) => [optimisticGoal, ...prev]);
    setGraphData(prev => ({
      nodes: [...prev.nodes, { id: `goal_${optimisticGoal.id}`, label: optimisticGoal.content, type: 'type.goal', status: 'pending' }],
      edges: [...prev.edges, { source: 'user', target: `goal_${optimisticGoal.id}`, relation: 'has_goal' }]
    }));
    setContent('');

    if (!online) {
      await enqueueItem('goal', { content: optimisticGoal.content, domain, week_tag: weekTag });
      toast('Saved offline');
      setSubmitting(false);
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ content: optimisticGoal.content, domain }),
      });
      const json = await res.json();
      if (!json.error) {
        fetchDashboardData();
      } else {
        toast.error(json.error ?? 'Failed to save goal');
      }
    } catch {
      await enqueueItem('goal', { content: optimisticGoal.content, domain, week_tag: weekTag });
    } finally {
      setSubmitting(false);
    }
  };

  const updateStatus = async (goalId: string, status: 'completed' | 'missed' | 'pending') => {
    setGoals((prev) => prev.map((g) => (g.id === goalId ? { ...g, status } : g)));
    setGraphData(prev => ({
      ...prev,
      nodes: prev.nodes.map(n => n.id === `goal_${goalId}` ? { ...n, status } : n)
    }));
    
    if (online) {
      fetch(`${API_URL}/api/goals/${goalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      }).catch(() => toast('Update queued offline'));
    }
  };

  const completed = goals.filter(g => g.status === 'completed').length;
  const missed = goals.filter(g => g.status === 'missed').length;
  
  const screenTimeNodes = graphData.nodes.filter(n => n.type === 'type.screen-time');
  const totalMins = screenTimeNodes.reduce((acc, curr) => {
    const match = curr.label.match(/\((\d+)m\)/);
    return acc + (match ? parseInt(match[1], 10) : 0);
  }, 0);
  const avgScreenTimeStr = totalMins > 0 ? `${(totalMins / 60).toFixed(1)} hrs` : '0 hrs';

  const handleNodeClick = async (nodeId: string) => {
    if (!online) return;
    try {
      const res = await fetch(`${API_URL}/api/graph/neighborhood/${encodeURIComponent(nodeId)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (json.data) {
        setGraphData(prev => {
          const newNodes = json.data.nodes.filter((nn: any) => !prev.nodes.find(pn => pn.id === nn.id));
          const newEdges = json.data.edges.filter((ne: any) => !prev.edges.find(pe => pe.source === ne.source && pe.target === ne.target));
          if (newNodes.length === 0 && newEdges.length === 0) return prev;
          
          return { nodes: [...prev.nodes, ...newNodes], edges: [...prev.edges, ...newEdges] };
        });
      }
    } catch { /* ignore */ }
  };

  // Framer Motion Variants
  const containerVars = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.1, delayChildren: 0.2 }
    }
  };
  const itemVars = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 300, damping: 24 } }
  };

  return (
    <div className="h-screen w-full relative overflow-hidden flex flex-col text-zinc-100 font-sans selection:bg-zinc-800">
      <AnimatedBackground />
      
      {/* ── TOP BAR ──────────────────────────────────────────── */}
      <motion.header 
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 20 }}
        className="flex-shrink-0 flex items-center justify-between px-6 py-4 cyber-panel z-20 shadow-[0_4px_25px_rgba(255,0,60,0.15)]"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-none bg-[#00f3ff]/20 border border-[#00f3ff] text-[#00f3ff] flex items-center justify-center font-bold text-xs uppercase shadow-[0_0_10px_rgba(0,243,255,0.5)]">
            RC
          </div>
          <h1 className="text-[16px] font-bold tracking-widest text-[#ff003c] uppercase cyber-glitch">RealityCheck</h1>
          {online ? <Wifi size={14} className="text-[#00f3ff] ml-2 drop-shadow-[0_0_5px_#00f3ff]" /> : <WifiOff size={14} className="text-[#ff003c] ml-2 drop-shadow-[0_0_5px_#ff003c]" />}
        </div>
        
        <div className="flex items-center gap-4">
          <Link to="/tracker" className="cyber-btn px-4 py-2 text-xs flex items-center gap-2 hover:-translate-y-1 transition-transform">
            <Activity size={14} /> RAW FEED
          </Link>
          <span className="px-3 py-1 bg-[#00f3ff]/10 border border-[#00f3ff]/30 text-[11px] font-bold tracking-widest text-[#00f3ff] uppercase drop-shadow-[0_0_5px_#00f3ff]">
            {weekTag.replace('week.', '')}
          </span>
          <button className="text-[#ff003c]/60 hover:text-[#ff003c] hover:drop-shadow-[0_0_8px_#ff003c] transition-all hover:scale-110 active:scale-95" onClick={signOut} title="Sign Out">
            <LogOut size={16} />
          </button>
        </div>
      </motion.header>

      {/* ── ROW 1: STATS BAR ─────────────────────────────────── */}
      <motion.div 
        variants={containerVars}
        initial="hidden"
        animate="show"
        className="flex-shrink-0 grid grid-cols-2 lg:grid-cols-4 px-6 gap-6 py-4 z-20"
      >
        <motion.div variants={itemVars} className="cyber-card p-5 flex flex-col justify-center relative group overflow-hidden hover:border-[#00f3ff] hover:shadow-[0_0_15px_rgba(0,243,255,0.4)]">
          <div className="flex items-center gap-2 mb-2 z-10">
            <Target size={14} className="text-[#00f3ff]" />
            <span className="text-[10px] text-[#00f3ff] uppercase tracking-widest font-bold drop-shadow-[0_0_5px_#00f3ff]">Goals Logged</span>
          </div>
          <span className="text-3xl font-bold tracking-tight text-white z-10 drop-shadow-[0_0_8px_#fff]">{goals.length}</span>
        </motion.div>
        
        <motion.div variants={itemVars} className="cyber-card p-5 flex flex-col justify-center relative group hover:border-[#39ff14] hover:shadow-[0_0_15px_rgba(57,255,20,0.4)]">
          <div className="flex items-center gap-2 mb-2 z-10">
             <div className="w-2 h-2 rounded-none bg-[#39ff14] shadow-[0_0_8px_#39ff14]" />
            <span className="text-[10px] text-[#39ff14] uppercase tracking-widest font-bold drop-shadow-[0_0_5px_#39ff14]">Completed</span>
          </div>
          <span className="text-3xl font-bold tracking-tight text-[#39ff14] z-10 drop-shadow-[0_0_8px_#39ff14]">{completed}</span>
        </motion.div>

        <motion.div variants={itemVars} className="cyber-card p-5 flex flex-col justify-center relative group hover:border-[#ff003c] hover:shadow-[0_0_15px_rgba(255,0,60,0.4)]">
          <div className="flex items-center gap-2 mb-2 z-10">
            <div className="w-2 h-2 rounded-none bg-[#ff003c] shadow-[0_0_8px_#ff003c]" />
            <span className="text-[10px] text-[#ff003c] uppercase tracking-widest font-bold drop-shadow-[0_0_5px_#ff003c]">Missed</span>
          </div>
          <span className="text-3xl font-bold tracking-tight text-[#ff003c] z-10 drop-shadow-[0_0_8px_#ff003c]">{missed}</span>
        </motion.div>

        <motion.div variants={itemVars} className="cyber-card p-5 flex flex-col justify-center relative group hover:border-[#fcee0a] hover:shadow-[0_0_15px_rgba(252,238,10,0.4)]">
          <div className="flex items-center gap-2 mb-2 z-10">
             <Activity size={14} className="text-[#fcee0a]" />
            <span className="text-[10px] text-[#fcee0a] uppercase tracking-widest font-bold drop-shadow-[0_0_5px_#fcee0a]">Tracked Apps</span>
          </div>
          <span className="text-3xl font-bold tracking-tight text-white z-10 drop-shadow-[0_0_8px_#fff]">{avgScreenTimeStr}</span>
        </motion.div>
      </motion.div>

      {/* ── MAIN CONTENT: ROWS 2 & 3 ─────────────────────────── */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative z-10 px-6 pb-6 gap-6">
        
        {/* ROW 2: LEFT PANEL (Graph) */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 25, delay: 0.4 }}
          className="lg:flex-1 h-[50vh] lg:h-full flex flex-col relative cyber-card overflow-hidden shadow-[0_0_30px_rgba(0,243,255,0.1)]"
        >
          <div className="absolute top-6 left-6 z-10 pointer-events-none">
            <h2 className="text-lg font-bold tracking-widest text-[#00f3ff] mb-1 cyber-glitch uppercase">Behavioral Graph</h2>
            <p className="text-[11px] text-[#00f3ff]/60 uppercase tracking-widest font-bold">Mapping intentionality</p>
          </div>
          
          {loadingInitial ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="animate-spin text-[#00f3ff]" size={32} />
            </div>
          ) : (
             <GraphVisualizer 
               graphData={graphData} 
               onNodeClick={handleNodeClick} 
               onNodeDoubleClick={() => toast('Node Details Sidebar coming soon')}
             />
          )}
        </motion.div>

        {/* ROW 3: RIGHT PANEL (Tabs) */}
        <motion.div 
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 25, delay: 0.5 }}
          className="lg:w-[400px] h-[50vh] lg:h-full flex flex-col cyber-card overflow-hidden relative z-10 shadow-[0_0_30px_rgba(255,0,60,0.1)]"
        >
          
          <div className="flex p-3 gap-2 flex-shrink-0 bg-[#050510] border-b border-[#00f3ff]/30 relative z-20">
            {['goals', 'report', 'simulator', 'calendar'].map((tab) => (
              <button
                key={tab}
                onClick={() => tab === 'simulator' ? navigate('/simulator') : setActiveTab(tab as any)}
                className={`relative flex-1 py-2 px-3 text-[13px] font-bold uppercase tracking-widest transition-colors flex items-center justify-center gap-2 z-10 ${
                  activeTab === tab ? 'text-white' : 'text-[#00f3ff]/50 hover:text-[#00f3ff]'
                }`}
              >
                {activeTab === tab && (
                  <motion.div
                    layoutId="activeTabIndicator"
                    className="absolute inset-0 bg-[#ff003c]/20 border border-[#ff003c] -z-10 shadow-[0_0_15px_rgba(255,0,60,0.4)] clip-path-polygon"
                    style={{ clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)' }}
                    transition={{ type: 'spring', bounce: 0.2, duration: 0.6 }}
                  />
                )}
                {tab === 'goals' && <Target size={14} className={activeTab === tab ? 'text-white' : ''} />}
                {tab === 'report' && <FileText size={14} className={activeTab === tab ? 'text-white' : ''} />}
                {tab === 'simulator' && <BarChart2 size={14} className={activeTab === tab ? 'text-white' : ''} />}
                {tab === 'calendar' && <Calendar size={14} className={activeTab === tab ? 'text-white' : ''} />}
                {tab}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5 custom-scrollbar relative">
            <AnimatePresence mode="wait">
              {activeTab === 'goals' && (
                <motion.div 
                  key="goals"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="space-y-6"
                >
                  
                  {/* Daily Ritual Block */}
                  <DailyRitual goals={goals.filter(g => g.status === 'pending')} />

                  {/* Reality Score */}
                  <RealityScoreCard />

                  {/* Streak Display */}
                  <StreakDisplay />

                  {/* Embedded Goal Input */}
                  <div className="bg-[#050510] border border-[#ff003c]/30 p-4 focus-within:border-[#ff003c] transition-colors relative isolate clip-path-polygon" style={{ clipPath: 'polygon(15px 0, 100% 0, 100% calc(100% - 15px), calc(100% - 15px) 100%, 0 100%, 0 15px)' }}>
                    <form onSubmit={handleSubmit} className="flex flex-col">
                      <textarea
                        className="w-full bg-transparent text-[#00f3ff] placeholder:text-[#00f3ff]/30 border-none text-[14px] leading-relaxed focus:ring-0 resize-none outline-none pb-3 font-mono"
                        placeholder="Log a new tactical intention..."
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        rows={2}
                        required
                      />
                      <div className="flex justify-between items-center border-t border-[#ff003c]/30 pt-3">
                        <select
                          className="bg-transparent text-[11px] tracking-wider uppercase font-bold text-[#fcee0a] outline-none hover:text-[#fcee0a]/80 transition-colors cursor-pointer appearance-none"
                          value={domain}
                          onChange={(e) => setDomain(e.target.value)}
                        >
                          {DOMAINS.map((d) => <option key={d} value={d} className="bg-[#050510]">{d}</option>)}
                        </select>
                        <button
                          type="submit"
                          disabled={submitting || !content.trim()}
                          className="cyber-btn danger px-5 py-2 font-bold text-[12px] flex items-center gap-2 transform active:scale-95 disabled:opacity-50"
                        >
                          {submitting ? <Loader2 size={14} className="animate-spin" /> : 'Execute'}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Goals Feed */}
                  <motion.div variants={containerVars} initial="hidden" animate="show" className="space-y-3">
                    {loadingInitial ? (
                      [1,2,3].map(i => <div key={i} className="h-24 bg-[#00f3ff]/10 border border-[#00f3ff]/20 animate-pulse" />)
                    ) : goals.length === 0 ? (
                      <div className="text-center py-12 text-[#ff003c] font-mono text-[13px] uppercase tracking-widest opacity-80">No intentions set. Matrix empty.</div>
                    ) : (
                      goals.map((goal) => (
                        <motion.div 
                          variants={itemVars}
                          key={goal.id} 
                          className="group relative bg-[#0a0a1a] hover:bg-[#0f0f2a] border border-[#00f3ff]/20 hover:border-[#00f3ff]/60 p-5 flex flex-col gap-3 transition-colors overflow-hidden"
                          style={{ clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)' }}
                        >
                          <div className="absolute top-0 left-0 w-1 h-full bg-[#00f3ff] group-hover:shadow-[0_0_10px_#00f3ff] transition-all"/>
                          <div className="flex justify-between items-start pl-2">
                            <span className="text-[9px] uppercase font-bold tracking-[0.2em] text-[#fcee0a]">{goal.domain}</span>
                            <span className={`text-[9px] uppercase font-bold tracking-widest px-2 py-0.5 ${
                              goal.status === 'completed' ? 'text-[#39ff14] bg-[#39ff14]/10 border border-[#39ff14]/30 shadow-[0_0_5px_rgba(57,255,20,0.3)]' :
                              goal.status === 'missed' ? 'text-[#ff003c] bg-[#ff003c]/10 border border-[#ff003c]/30 shadow-[0_0_5px_rgba(255,0,60,0.3)]' :
                              'text-[#00f3ff] bg-[#00f3ff]/10 border border-[#00f3ff]/30'
                            }`}>
                              {goal.status}
                            </span>
                          </div>
                          <p className="text-[14px] text-white leading-relaxed font-mono pl-2">{goal.content}</p>
                          
                          <div className="flex gap-2 pt-2 mt-1 opacity-100 lg:opacity-0 group-hover:opacity-100 transition-opacity pl-2">
                            {goal.status !== 'completed' && (
                              <button onClick={() => updateStatus(goal.id, 'completed')} className="text-[#39ff14] hover:bg-[#39ff14]/20 bg-[#39ff14]/10 border border-[#39ff14]/50 py-1.5 px-3 text-[11px] font-bold uppercase transition-colors flex items-center gap-1">
                                <CheckCircle2 size={12}/> Done
                              </button>
                            )}
                            {goal.status !== 'missed' && (
                              <button onClick={() => updateStatus(goal.id, 'missed')} className="text-[#ff003c] hover:bg-[#ff003c]/20 bg-[#ff003c]/10 border border-[#ff003c]/50 py-1.5 px-3 text-[11px] font-bold uppercase transition-colors flex items-center gap-1">
                                <XCircle size={12}/> Missed
                              </button>
                            )}
                             {goal.status !== 'pending' && (
                              <button onClick={() => updateStatus(goal.id, 'pending')} className="text-[#00f3ff] hover:bg-[#00f3ff]/20 bg-[#00f3ff]/10 border border-[#00f3ff]/50 py-1.5 px-3 text-[11px] font-bold uppercase transition-colors flex items-center gap-1 ml-auto">
                                <Clock size={12}/> Reset
                              </button>
                            )}
                          </div>
                        </motion.div>
                      ))
                    )}
                  </motion.div>
                </motion.div>
              )}
              
              {activeTab === 'report' && (
                <motion.div 
                  key="report"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                >
                  <RealityReport />
                </motion.div>
              )}
              
              {activeTab === 'calendar' && (
                <motion.div 
                  key="calendar"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="h-full"
                >
                  <HeatMapCalendar />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      <NotificationPrompt />
    </div>
  );
}
