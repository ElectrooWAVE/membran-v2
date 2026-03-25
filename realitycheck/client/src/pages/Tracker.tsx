import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, Activity, Eye, ShieldAlert, Cpu } from 'lucide-react';
import AnimatedBackground from '../components/AnimatedBackground';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL;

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

export default function Tracker() {
  const { session } = useAuth();
  const token = session?.access_token ?? '';
  const weekTag = getWeekTag();
  
  const [nodes, setNodes] = useState<any[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  
  const [judgment, setJudgment] = useState<string | null>(null);
  const [judging, setJudging] = useState(false);

  const fetchRawFeed = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/api/tracker/raw?week=${weekTag}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const json = await res.json();
        const sorted = (json.data?.nodes || []).sort((a: any, b: any) => {
          const tA = new Date(a.start_time || 0).getTime();
          const tB = new Date(b.start_time || 0).getTime();
          return tB - tA;
        });
        setNodes(sorted);
      }
    } catch {
      toast.error("Failed to map raw feed.");
    } finally {
      setLoadingFeed(false);
    }
  }, [token, weekTag]);

  useEffect(() => {
    fetchRawFeed();
    const int = setInterval(fetchRawFeed, 15000);
    return () => clearInterval(int);
  }, [fetchRawFeed]);

  const requestJudgment = async () => {
    if (nodes.length === 0) return;
    setJudging(true);
    try {
      const { data, error } = await supabase.functions.invoke('tracker_judge', {
        body: { nodes: nodes.slice(0, 50) }
      });
      if (error) {
        throw error;
      }
      setJudgment(data.judgment);
    } catch (e: any) {
      toast.error(`Judgment Error: ${e.message}`);
    } finally {
      setJudging(false);
    }
  };

  useEffect(() => {
    if (nodes.length > 0 && !judgment && !judging) {
      requestJudgment();
    }
    const int = setInterval(requestJudgment, 60000);
    return () => clearInterval(int);
  }, [nodes.length]);

  return (
    <div className="h-screen w-full relative overflow-hidden flex flex-col" style={{ color: 'var(--rc-text-primary)', fontFamily: 'var(--rc-font-body)' }}>
      <AnimatedBackground />

      <header className="flex-shrink-0 flex items-center justify-between px-6 z-20" style={{
        background: 'rgba(10,11,18,0.95)',
        backdropFilter: 'blur(20px)',
        borderBottom: '1px solid var(--rc-border-mid)',
        height: '56px',
      }}>
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-md flex items-center justify-center" style={{
            background: 'rgba(155,92,255,0.1)',
            border: '1px solid rgba(155,92,255,0.4)',
            color: 'var(--rc-neon-violet)',
          }}>
            <Eye size={16} />
          </div>
          <div>
            <h1 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '14px', fontWeight: 700, letterSpacing: '0.12em', color: 'var(--rc-neon-cyan)', textTransform: 'uppercase' }}>Panopticon Tracker</h1>
            <p style={{ fontFamily: 'var(--rc-font-display)', fontSize: '9px', letterSpacing: '0.2em', color: 'var(--rc-text-tertiary)', textTransform: 'uppercase' }}>Raw Reality Stream</p>
          </div>
        </div>
        <button 
          onClick={requestJudgment}
          disabled={judging || nodes.length === 0}
          className="cyber-btn flex items-center gap-2 px-4 py-2 disabled:opacity-40 transition-transform hover:-translate-y-0.5"
          style={{ fontSize: '11px' }}
        >
          {judging ? <Loader2 size={14} className="animate-spin" /> : <ShieldAlert size={14} />}
          Force Evaluation
        </button>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row p-6 gap-6 relative z-10 overflow-hidden">
        
        {/* LEFT PANEL: ACTIVE AI JUDGMENT */}
        <motion.div 
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          className="lg:w-[400px] flex-shrink-0 flex flex-col relative overflow-hidden"
          style={{ background: 'var(--rc-bg-deep)', border: '1px solid var(--rc-border-subtle)', borderRadius: '8px' }}
        >
          <div className="p-5 flex items-center justify-between" style={{ borderBottom: '1px solid var(--rc-border-subtle)', background: 'var(--rc-bg-surface)' }}>
            <div className="flex items-center gap-2" style={{ color: 'var(--rc-neon-cyan)' }}>
              <Cpu size={16} />
              <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '10px', fontWeight: 500, letterSpacing: '0.15em', textTransform: 'uppercase' }}>Active Analysis</span>
            </div>
            {judging && <div style={{ width: '8px', height: '8px', background: 'var(--rc-neon-violet)', borderRadius: '50%', animation: 'pulse 1.5s infinite', boxShadow: 'var(--rc-glow-violet)' }} />}
          </div>
          <div className="flex-1 p-6 relative flex flex-col items-center justify-center custom-scrollbar overflow-y-auto">
            <AnimatePresence mode="wait">
              {judging && !judgment ? (
                <motion.div 
                  key="loading"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="flex flex-col items-center gap-4"
                >
                  <Activity size={32} className="animate-pulse" style={{ color: 'var(--rc-neon-cyan)', filter: 'drop-shadow(0 0 10px rgba(0,245,228,0.4))' }} />
                  <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '10px', letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--rc-neon-cyan)', display: 'flex', alignItems: 'center', gap: '8px' }}>Scanning matrix...</span>
                </motion.div>
              ) : judgment ? (
                <motion.div 
                  key="judgment"
                  initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring' }}
                  className="w-full h-full"
                >
                  <p style={{ fontSize: '13px', color: 'var(--rc-text-secondary)', fontFamily: 'var(--rc-font-display)', lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>{judgment}</p>
                </motion.div>
              ) : (
                <motion.div key="empty" style={{ color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', fontSize: '11px', letterSpacing: '0.15em', textTransform: 'uppercase' }}>Awaiting telemetry datastream...</motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        {/* RIGHT PANEL: RAW FEED */}
        <motion.div 
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          className="lg:flex-1 flex flex-col relative overflow-hidden"
          style={{ background: 'var(--rc-bg-deep)', border: '1px solid var(--rc-border-subtle)', borderRadius: '8px' }}
        >
          <div className="p-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--rc-border-subtle)', background: 'var(--rc-bg-surface)' }}>
            <div className="flex items-center gap-2">
              <Activity size={18} style={{ color: 'var(--rc-neon-violet)' }} />
              <span style={{ fontFamily: 'var(--rc-font-display)', fontSize: '11px', fontWeight: 500, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--rc-text-accent)' }}>Raw Log Stream</span>
            </div>
            <span style={{
              fontFamily: 'var(--rc-font-display)',
              fontSize: '10px',
              background: 'rgba(0,245,228,0.08)',
              color: 'var(--rc-neon-cyan)',
              border: '1px solid rgba(0,245,228,0.3)',
              padding: '4px 8px',
              borderRadius: '4px',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              fontWeight: 600,
            }}>
              {nodes.length} Entities
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-6 custom-scrollbar" style={{ background: 'var(--rc-bg-void)' }}>
            {loadingFeed ? (
              <div className="flex justify-center py-10"><Loader2 className="animate-spin" style={{ color: 'var(--rc-neon-cyan)' }} /></div>
            ) : nodes.length === 0 ? (
              <div style={{ textAlign: 'center', color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', fontSize: '11px', padding: '40px 0', letterSpacing: '0.15em', textTransform: 'uppercase' }}>No tracked data found. Matrix barren.</div>
            ) : (
              <div className="flex flex-col gap-4">
                {nodes.map((node, idx) => (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: idx * 0.05 }}
                    key={node.id} 
                    className="flex flex-col group relative overflow-hidden transition-all"
                    style={{
                      background: 'var(--rc-bg-surface)',
                      border: '1px solid var(--rc-border-subtle)',
                      borderRadius: '6px',
                      padding: '16px',
                      fontSize: '12px',
                      fontFamily: 'var(--rc-font-display)',
                    }}
                  >
                    {/* Top accent line */}
                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '1px', background: 'linear-gradient(90deg, var(--rc-neon-cyan), transparent)' }} />
                    
                    <div className="flex justify-between items-start mb-2">
                      <div style={{
                        background: 'rgba(155,92,255,0.15)',
                        color: 'var(--rc-neon-violet)',
                        padding: '2px 8px',
                        fontSize: '9px',
                        fontWeight: 600,
                        letterSpacing: '0.12em',
                        textTransform: 'uppercase',
                        borderRadius: '3px',
                        border: '1px solid rgba(155,92,255,0.3)',
                      }}>
                        {node.type?.replace('type.', '') || 'SYS_EVENT'}
                      </div>
                      <span style={{ fontSize: '10px', color: 'var(--rc-text-tertiary)' }}>{new Date(node.start_time || node.timestamp || Date.now()).toLocaleTimeString()}</span>
                    </div>
                    
                    <span style={{ color: 'var(--rc-text-primary)', fontSize: '13px', fontWeight: 600, marginBottom: '12px' }}>{node.label}</span>
                    
                    {node.raw_data && Object.keys(node.raw_data).length > 0 && (
                      <div style={{
                        padding: '12px',
                        background: 'var(--rc-bg-deep)',
                        border: '1px solid var(--rc-border-subtle)',
                        borderLeft: '2px solid var(--rc-neon-cyan)',
                        borderRadius: '0 4px 4px 0',
                        overflow: 'auto',
                        fontSize: '11px',
                        color: 'var(--rc-text-secondary)',
                        lineHeight: 1.6,
                      }}>
                        <pre>
                          {JSON.stringify(node.raw_data, null, 2)}
                        </pre>
                      </div>
                    )}
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
