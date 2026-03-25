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
    <div className="h-screen w-full relative overflow-hidden flex flex-col font-[var(--rc-font-body)] selection:bg-[#1C1F35]" style={{ color: 'var(--rc-text-primary)' }}>
      <AnimatedBackground />
      
      {/* ── TOP BAR ──────────────────────────────────────────── */}
      <motion.header 
        initial={{ y: -50, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 20 }}
        className="flex-shrink-0 flex items-center justify-between px-6 z-20"
        style={{
          background: 'rgba(10, 11, 18, 0.95)',
          backdropFilter: 'blur(20px)',
          borderBottom: '1px solid rgba(0, 245, 228, 0.15)',
          height: '56px',
          position: 'sticky',
          top: 0,
        }}
      >
        <div className="flex items-center gap-3">
          <span style={{
            display: 'inline-block',
            width: '8px',
            height: '8px',
            background: 'var(--rc-neon-cyan)',
            borderRadius: '50%',
            boxShadow: 'var(--rc-glow-cyan)',
            animation: 'pulse 2s ease-in-out infinite',
          }} />
          <h1 style={{
            fontFamily: 'var(--rc-font-display)',
            fontWeight: 700,
            fontSize: '15px',
            letterSpacing: '0.12em',
            color: 'var(--rc-neon-cyan)',
            textTransform: 'uppercase' as const,
          }}>REALITYCHECK</h1>
          {online ? <Wifi size={14} style={{ color: 'var(--rc-neon-green)' }} /> : <WifiOff size={14} style={{ color: 'var(--rc-neon-red)' }} />}
        </div>
        
        <div className="flex items-center gap-4">
          <Link to="/tracker" className="cyber-btn px-4 py-2 text-xs flex items-center gap-2 no-underline hover:-translate-y-0.5 transition-transform">
            <Activity size={14} /> RAW FEED
          </Link>
          <span style={{
            padding: '4px 10px',
            background: 'rgba(0,245,228,0.08)',
            border: '1px solid rgba(0,245,228,0.15)',
            borderRadius: '4px',
            fontFamily: 'var(--rc-font-display)',
            fontSize: '11px',
            letterSpacing: '0.08em',
            color: 'var(--rc-text-accent)',
          }}>
            {weekTag.replace('week.', '')}
          </span>
          <button 
            style={{ color: 'var(--rc-text-secondary)', background: 'none', border: 'none', cursor: 'pointer', transition: 'color 0.2s' }}
            onClick={signOut} 
            title="Sign Out"
            onMouseEnter={e => (e.currentTarget.style.color = 'var(--rc-neon-red)')}
            onMouseLeave={e => (e.currentTarget.style.color = 'var(--rc-text-secondary)')}
          >
            <LogOut size={16} />
          </button>
        </div>
      </motion.header>

      {/* ── ROW 1: STATS BAR ─────────────────────────────────── */}
      <motion.div 
        variants={containerVars}
        initial="hidden"
        animate="show"
        className="flex-shrink-0 grid grid-cols-2 lg:grid-cols-4 z-20"
        style={{
          background: 'var(--rc-bg-deep)',
          borderBottom: '1px solid var(--rc-border-subtle)',
          padding: 0,
        }}
      >
        {/* Goals Logged */}
        <motion.div variants={itemVars} style={{ padding: '12px 24px', borderRight: '1px solid var(--rc-border-subtle)', display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <div className="flex items-center gap-2">
            <Target size={12} style={{ color: 'var(--rc-text-tertiary)' }} />
            <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '9px', letterSpacing: '0.15em', color: 'var(--rc-text-tertiary)', textTransform: 'uppercase' }}>Goals Logged</span>
          </div>
          <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '28px', fontWeight: 700, lineHeight: 1, color: 'var(--rc-text-primary)' }}>{goals.length}</span>
        </motion.div>
        
        {/* Completed */}
        <motion.div variants={itemVars} style={{ padding: '12px 24px', borderRight: '1px solid var(--rc-border-subtle)', display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <div className="flex items-center gap-2">
            <CheckCircle2 size={12} style={{ color: 'var(--rc-text-tertiary)' }} />
            <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '9px', letterSpacing: '0.15em', color: 'var(--rc-text-tertiary)', textTransform: 'uppercase' }}>Completed</span>
          </div>
          <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '28px', fontWeight: 700, lineHeight: 1, color: 'var(--rc-neon-green)', textShadow: '0 0 8px rgba(57,255,111,0.5)' }}>{completed}</span>
        </motion.div>

        {/* Missed */}
        <motion.div variants={itemVars} style={{ padding: '12px 24px', borderRight: '1px solid var(--rc-border-subtle)', display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <div className="flex items-center gap-2">
            <XCircle size={12} style={{ color: 'var(--rc-text-tertiary)' }} />
            <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '9px', letterSpacing: '0.15em', color: 'var(--rc-text-tertiary)', textTransform: 'uppercase' }}>Missed</span>
          </div>
          <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '28px', fontWeight: 700, lineHeight: 1, color: 'var(--rc-neon-red)', textShadow: '0 0 8px rgba(255,69,103,0.5)' }}>{missed}</span>
        </motion.div>

        {/* Tracked Apps */}
        <motion.div variants={itemVars} style={{ padding: '12px 24px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <div className="flex items-center gap-2">
            <Activity size={12} style={{ color: 'var(--rc-text-tertiary)' }} />
            <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '9px', letterSpacing: '0.15em', color: 'var(--rc-text-tertiary)', textTransform: 'uppercase' }}>Tracked Apps</span>
          </div>
          <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '28px', fontWeight: 700, lineHeight: 1, color: 'var(--rc-neon-blue)' }}>{avgScreenTimeStr}</span>
        </motion.div>
      </motion.div>

      {/* ── MAIN CONTENT: ROWS 2 & 3 ─────────────────────────── */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative z-10 px-6 pb-6 gap-6 pt-6">
        
        {/* ROW 2: LEFT PANEL (Graph) */}
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 25, delay: 0.4 }}
          className="lg:flex-1 h-[50vh] lg:h-full flex flex-col relative overflow-hidden"
          style={{
            background: 'var(--rc-bg-deep)',
            border: '1px solid var(--rc-border-subtle)',
            borderRadius: '8px',
          }}
        >
          <div className="absolute top-6 left-6 z-10 pointer-events-none">
            <h2 style={{
              fontFamily: 'var(--rc-font-display)',
              fontSize: '10px',
              fontWeight: 500,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: 'var(--rc-text-accent)',
              marginBottom: '4px',
            }}>Behavioral Graph</h2>
            <p style={{
              fontFamily: 'var(--rc-font-display)',
              fontSize: '9px',
              letterSpacing: '0.15em',
              color: 'var(--rc-text-tertiary)',
            }}>MAPPING INTENTIONALITY</p>
          </div>
          
          {loadingInitial ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="animate-spin" size={32} style={{ color: 'var(--rc-neon-cyan)' }} />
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
          className="lg:w-[400px] h-[50vh] lg:h-full flex flex-col overflow-hidden relative z-10"
          style={{
            background: 'var(--rc-bg-deep)',
            border: '1px solid var(--rc-border-subtle)',
            borderRadius: '8px',
          }}
        >
          
          {/* Tab Bar */}
          <div className="flex gap-1 flex-shrink-0 relative z-20" style={{
            padding: '8px 12px',
            background: 'var(--rc-bg-deep)',
            borderBottom: '1px solid var(--rc-border-subtle)',
          }}>
            {['goals', 'report', 'simulator', 'calendar'].map((tab) => (
              <button
                key={tab}
                onClick={() => tab === 'simulator' ? navigate('/simulator') : setActiveTab(tab as any)}
                className="relative flex-1 py-2 px-2 flex items-center justify-center gap-1.5 z-10 transition-colors"
                style={{
                  fontFamily: 'var(--rc-font-display)',
                  fontSize: '11px',
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  fontWeight: 500,
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: activeTab === tab ? 'var(--rc-neon-cyan)' : 'var(--rc-text-secondary)',
                  borderBottom: activeTab === tab ? '2px solid var(--rc-neon-cyan)' : '2px solid transparent',
                }}
              >
                {tab === 'goals' && <Target size={12} />}
                {tab === 'report' && <FileText size={12} />}
                {tab === 'simulator' && <BarChart2 size={12} />}
                {tab === 'calendar' && <Calendar size={12} />}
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

                  {/* Goal Input */}
                  <div style={{
                    background: 'var(--rc-bg-surface)',
                    border: '1px solid var(--rc-border-subtle)',
                    borderRadius: '8px',
                    padding: '16px',
                    transition: 'border-color 0.2s',
                  }}>
                    <form onSubmit={handleSubmit} className="flex flex-col">
                      <textarea
                        style={{
                          width: '100%',
                          background: 'var(--rc-bg-deep)',
                          color: 'var(--rc-text-primary)',
                          border: '1px solid var(--rc-border-subtle)',
                          borderRadius: '6px',
                          padding: '10px 12px',
                          fontSize: '13px',
                          fontFamily: 'var(--rc-font-body)',
                          resize: 'none',
                          outline: 'none',
                        }}
                        placeholder="Log a new goal..."
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        rows={2}
                        required
                      />
                      <div className="flex justify-between items-center pt-3" style={{ borderTop: '1px solid var(--rc-border-subtle)', marginTop: '12px' }}>
                        <select
                          style={{
                            background: 'transparent',
                            fontSize: '11px',
                            letterSpacing: '0.1em',
                            textTransform: 'uppercase',
                            fontFamily: 'var(--rc-font-display)',
                            fontWeight: 500,
                            color: 'var(--rc-neon-violet)',
                            outline: 'none',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                          value={domain}
                          onChange={(e) => setDomain(e.target.value)}
                        >
                          {DOMAINS.map((d) => <option key={d} value={d} style={{ background: 'var(--rc-bg-surface)' }}>{d}</option>)}
                        </select>
                        <button
                          type="submit"
                          disabled={submitting || !content.trim()}
                          className="cyber-btn px-5 py-2 flex items-center gap-2 disabled:opacity-40"
                          style={{ fontSize: '12px', fontWeight: 700 }}
                        >
                          {submitting ? <Loader2 size={14} className="animate-spin" /> : 'Submit'}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Goals Feed */}
                  <motion.div variants={containerVars} initial="hidden" animate="show" className="space-y-2">
                    {loadingInitial ? (
                      [1,2,3].map(i => <div key={i} style={{ height: '80px', background: 'var(--rc-bg-surface)', border: '1px solid var(--rc-border-subtle)', borderRadius: '6px', animation: 'shimmer 1.5s infinite', backgroundSize: '200% 100%', backgroundImage: `linear-gradient(90deg, var(--rc-bg-surface) 25%, var(--rc-bg-raised) 50%, var(--rc-bg-surface) 75%)` }} />)
                    ) : goals.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', fontSize: '12px', letterSpacing: '0.15em', textTransform: 'uppercase' }}>No goals set. Matrix empty.</div>
                    ) : (
                      goals.map((goal) => (
                        <motion.div 
                          variants={itemVars}
                          key={goal.id} 
                          className="group relative transition-colors overflow-hidden"
                          style={{
                            background: 'var(--rc-bg-surface)',
                            border: '1px solid var(--rc-border-subtle)',
                            borderLeft: `3px solid ${goal.status === 'completed' ? 'var(--rc-neon-green)' : goal.status === 'missed' ? 'var(--rc-neon-red)' : 'var(--rc-text-tertiary)'}`,
                            borderRadius: '0 6px 6px 0',
                            padding: '8px 12px',
                          }}
                        >
                          <div className="flex justify-between items-start mb-1">
                            <span style={{
                              fontFamily: 'var(--rc-font-display)',
                              fontSize: '9px',
                              textTransform: 'uppercase',
                              fontWeight: 600,
                              letterSpacing: '0.18em',
                              color: 'var(--rc-text-tertiary)',
                            }}>{goal.domain}</span>
                            <span style={{
                              fontFamily: 'var(--rc-font-display)',
                              fontSize: '9px',
                              letterSpacing: '0.12em',
                              textTransform: 'uppercase',
                              fontWeight: 600,
                              padding: '2px 7px',
                              borderRadius: '3px',
                              ...(goal.status === 'completed' ? { background: 'rgba(57,255,111,0.1)', color: 'var(--rc-neon-green)', border: '1px solid rgba(57,255,111,0.3)' } :
                                goal.status === 'missed' ? { background: 'rgba(255,69,103,0.1)', color: 'var(--rc-neon-red)', border: '1px solid rgba(255,69,103,0.3)' } :
                                { background: 'rgba(77,159,255,0.1)', color: 'var(--rc-neon-blue)', border: '1px solid rgba(77,159,255,0.3)' })
                            }}>
                              {goal.status}
                            </span>
                          </div>
                          <p style={{ fontSize: '13px', color: 'var(--rc-text-primary)', lineHeight: 1.5 }}>{goal.content}</p>
                          
                          <div className="flex gap-2 pt-2 mt-1 opacity-100 lg:opacity-0 group-hover:opacity-100 transition-opacity">
                            {goal.status !== 'completed' && (
                              <button onClick={() => updateStatus(goal.id, 'completed')} style={{ color: 'var(--rc-neon-green)', background: 'rgba(57,255,111,0.08)', border: '1px solid rgba(57,255,111,0.3)', padding: '4px 8px', fontSize: '10px', fontFamily: 'var(--rc-font-display)', letterSpacing: '0.1em', textTransform: 'uppercase', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <CheckCircle2 size={11}/> Done
                              </button>
                            )}
                            {goal.status !== 'missed' && (
                              <button onClick={() => updateStatus(goal.id, 'missed')} style={{ color: 'var(--rc-neon-red)', background: 'rgba(255,69,103,0.08)', border: '1px solid rgba(255,69,103,0.3)', padding: '4px 8px', fontSize: '10px', fontFamily: 'var(--rc-font-display)', letterSpacing: '0.1em', textTransform: 'uppercase', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <XCircle size={11}/> Missed
                              </button>
                            )}
                             {goal.status !== 'pending' && (
                              <button onClick={() => updateStatus(goal.id, 'pending')} style={{ color: 'var(--rc-neon-blue)', background: 'rgba(77,159,255,0.08)', border: '1px solid rgba(77,159,255,0.3)', padding: '4px 8px', fontSize: '10px', fontFamily: 'var(--rc-font-display)', letterSpacing: '0.1em', textTransform: 'uppercase', borderRadius: '4px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', marginLeft: 'auto' }}>
                                <Clock size={11}/> Reset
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
