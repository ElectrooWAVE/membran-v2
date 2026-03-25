import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { enqueueItem } from '../lib/offlineQueue';
import { syncOfflineQueue } from '../lib/syncManager';
import NotificationPrompt from '../components/NotificationPrompt';
import RealityReport from '../components/RealityReport';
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
  Clock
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
  
  const [activeTab, setActiveTab] = useState<'goals' | 'report' | 'simulator'>('goals');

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
    show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } }
  };

  return (
    <div className="h-screen w-full relative overflow-hidden flex flex-col text-zinc-100 font-sans selection:bg-zinc-800">
      <AnimatedBackground />
      
      {/* ── TOP BAR ──────────────────────────────────────────── */}
      <motion.header 
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 20 }}
        className="flex-shrink-0 flex items-center justify-between px-6 py-4 glass-panel z-20"
      >
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-white to-zinc-400 text-black flex items-center justify-center font-bold text-xs uppercase shadow-lg shadow-white/10">
            RC
          </div>
          <h1 className="text-[16px] font-semibold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white to-zinc-400">RealityCheck</h1>
          {online ? <Wifi size={14} className="text-zinc-500 ml-2" /> : <WifiOff size={14} className="text-red-500 ml-2" />}
        </div>
        
        <div className="flex items-center gap-4">
          <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-medium tracking-widest text-zinc-400 backdrop-blur-md">
            {weekTag.replace('week.', '')}
          </span>
          <button className="text-zinc-500 hover:text-white transition-colors hover:scale-110 active:scale-95" onClick={signOut} title="Sign Out">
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
        <motion.div variants={itemVars} className="glass-card rounded-2xl p-5 flex flex-col justify-center relative group overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-white/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <div className="flex items-center gap-2 mb-2 z-10">
            <Target size={14} className="text-zinc-400" />
            <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-semibold">Goals Logged</span>
          </div>
          <span className="text-3xl font-light tracking-tight text-white z-10">{goals.length}</span>
        </motion.div>
        
        <motion.div variants={itemVars} className="glass-card rounded-2xl p-5 flex flex-col justify-center relative group hover:shadow-[0_8px_32px_-8px_rgba(16,185,129,0.3)] transition-shadow duration-500">
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <div className="flex items-center gap-2 mb-2 z-10">
             <div className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
            <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-semibold">Completed</span>
          </div>
          <span className="text-3xl font-light tracking-tight text-emerald-50 z-10">{completed}</span>
        </motion.div>

        <motion.div variants={itemVars} className="glass-card rounded-2xl p-5 flex flex-col justify-center relative group hover:shadow-[0_8px_32px_-8px_rgba(239,68,68,0.3)] transition-shadow duration-500">
           <div className="absolute inset-0 bg-gradient-to-br from-red-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <div className="flex items-center gap-2 mb-2 z-10">
            <div className="w-2 h-2 rounded-full bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.8)]" />
            <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-semibold">Missed</span>
          </div>
          <span className="text-3xl font-light tracking-tight text-red-50 z-10">{missed}</span>
        </motion.div>

        <motion.div variants={itemVars} className="glass-card rounded-2xl p-5 flex flex-col justify-center relative group hover:shadow-[0_8px_32px_-8px_rgba(245,158,11,0.3)] transition-shadow duration-500">
          <div className="absolute inset-0 bg-gradient-to-br from-amber-500/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
          <div className="flex items-center gap-2 mb-2 z-10">
             <Activity size={14} className="text-amber-400" />
            <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-semibold">Tracked Apps</span>
          </div>
          <span className="text-3xl font-light tracking-tight text-white z-10">{avgScreenTimeStr}</span>
        </motion.div>
      </motion.div>

      {/* ── MAIN CONTENT: ROWS 2 & 3 ─────────────────────────── */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative z-10 px-6 pb-6 gap-6">
        
        {/* ROW 2: LEFT PANEL (Graph) */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 25, delay: 0.4 }}
          className="lg:flex-1 h-[50vh] lg:h-full flex flex-col relative glass-card rounded-3xl overflow-hidden shadow-2xl"
        >
          <div className="absolute top-6 left-6 z-10 pointer-events-none">
            <h2 className="text-lg font-medium tracking-tight text-white mb-1">Behavioral Graph</h2>
            <p className="text-[11px] text-zinc-400 uppercase tracking-widest font-semibold">Mapping intentionality</p>
          </div>
          
          {loadingInitial ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="animate-spin text-zinc-600" size={32} />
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
          className="lg:w-[400px] h-[50vh] lg:h-full flex flex-col glass-card rounded-3xl overflow-hidden relative z-10 shadow-2xl"
        >
          
          <div className="flex p-3 gap-2 flex-shrink-0 bg-white/5 border-b border-white/5">
            {['goals', 'report', 'simulator'].map((tab) => (
              <button
                key={tab}
                onClick={() => tab === 'simulator' ? navigate('/simulator') : setActiveTab(tab as any)}
                className={`relative flex-1 py-2 px-3 rounded-xl text-[13px] font-semibold transition-colors flex items-center justify-center gap-2 z-10 ${
                  activeTab === tab ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                {activeTab === tab && (
                  <motion.div
                    layoutId="activeTabIndicator"
                    className="absolute inset-0 bg-white/10 border border-white/5 rounded-xl -z-10 shadow-[0_2px_10px_rgba(0,0,0,0.2)]"
                    transition={{ type: 'spring', bounce: 0.2, duration: 0.6 }}
                  />
                )}
                {tab === 'goals' && <Target size={14} />}
                {tab === 'report' && <FileText size={14} />}
                {tab === 'simulator' && <BarChart2 size={14} />}
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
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
                  
                  {/* Embedded Goal Input */}
                  <div className="bg-white/[0.03] border border-white/[0.08] rounded-2xl p-4 focus-within:bg-white/[0.05] focus-within:border-white/20 hover:border-white/[0.12] transition-colors relative isolate">
                    <form onSubmit={handleSubmit} className="flex flex-col">
                      <textarea
                        className="w-full bg-transparent text-white placeholder:text-zinc-600 border-none text-[14px] leading-relaxed focus:ring-0 resize-none outline-none pb-3"
                        placeholder="Set a new intention..."
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        rows={2}
                        required
                      />
                      <div className="flex justify-between items-center border-t border-white/10 pt-3">
                        <select
                          className="bg-transparent text-[11px] tracking-wider uppercase font-semibold text-zinc-400 outline-none hover:text-zinc-200 transition-colors cursor-pointer appearance-none"
                          value={domain}
                          onChange={(e) => setDomain(e.target.value)}
                        >
                          {DOMAINS.map((d) => <option key={d} value={d} className="bg-zinc-900">{d}</option>)}
                        </select>
                        <button
                          type="submit"
                          disabled={submitting || !content.trim()}
                          className="bg-zinc-100 hover:bg-white text-zinc-900 px-5 py-2 rounded-full font-semibold text-[12px] flex items-center gap-2 transition-transform transform active:scale-95 disabled:opacity-50 hover:shadow-[0_0_15px_rgba(255,255,255,0.4)]"
                        >
                          {submitting ? <Loader2 size={14} className="animate-spin" /> : 'Commit'}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Goals Feed */}
                  <motion.div variants={containerVars} initial="hidden" animate="show" className="space-y-3">
                    {loadingInitial ? (
                      [1,2,3].map(i => <div key={i} className="h-24 bg-white/5 rounded-2xl animate-pulse" />)
                    ) : goals.length === 0 ? (
                      <div className="text-center py-12 text-zinc-500 text-[13px] font-medium opacity-60">No intentions set. Start your journey.</div>
                    ) : (
                      goals.map((goal) => (
                        <motion.div 
                          variants={itemVars}
                          key={goal.id} 
                          className="group relative bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.05] hover:border-white/10 rounded-2xl p-5 flex flex-col gap-3 transition-colors overflow-hidden"
                        >
                          <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-transparent via-zinc-500/20 to-transparent group-hover:via-zinc-400/50 transition-colors"/>
                          <div className="flex justify-between items-start pl-2">
                            <span className="text-[9px] uppercase font-bold tracking-[0.2em] text-zinc-500">{goal.domain}</span>
                            <span className={`text-[9px] uppercase font-bold tracking-widest px-2 py-0.5 rounded-full ${
                              goal.status === 'completed' ? 'text-emerald-400 bg-emerald-400/10' :
                              goal.status === 'missed' ? 'text-red-400 bg-red-400/10' :
                              'text-zinc-400 bg-white/5'
                            }`}>
                              {goal.status}
                            </span>
                          </div>
                          <p className="text-[14px] text-zinc-300 leading-relaxed font-light pl-2">{goal.content}</p>
                          
                          <div className="flex gap-2 pt-2 mt-1 opacity-100 lg:opacity-0 group-hover:opacity-100 transition-opacity pl-2">
                            {goal.status !== 'completed' && (
                              <button onClick={() => updateStatus(goal.id, 'completed')} className="text-emerald-500 hover:text-emerald-300 bg-emerald-500/10 py-1.5 px-3 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1">
                                <CheckCircle2 size={12}/> Done
                              </button>
                            )}
                            {goal.status !== 'missed' && (
                              <button onClick={() => updateStatus(goal.id, 'missed')} className="text-red-500 hover:text-red-300 bg-red-500/10 py-1.5 px-3 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1">
                                <XCircle size={12}/> Missed
                              </button>
                            )}
                             {goal.status !== 'pending' && (
                              <button onClick={() => updateStatus(goal.id, 'pending')} className="text-zinc-400 hover:text-zinc-200 bg-white/5 py-1.5 px-3 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 ml-auto">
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
            </AnimatePresence>
          </div>
        </motion.div>
      </div>

      <NotificationPrompt />
    </div>
  );
}
