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
        // Sort newest first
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
      // Invoke the Supabase Edge Function directly
      const { data, error } = await supabase.functions.invoke('tracker_judge', {
        body: { nodes: nodes.slice(0, 50) } // Send just the top 50 recents to keep context sane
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

  // Auto-judge every 60 seconds
  useEffect(() => {
    if (nodes.length > 0 && !judgment && !judging) {
      requestJudgment();
    }
    const int = setInterval(requestJudgment, 60000);
    return () => clearInterval(int);
  }, [nodes.length]);

  return (
    <div className="h-screen w-full relative overflow-hidden flex flex-col text-zinc-100 font-sans">
      <AnimatedBackground />

      <header className="flex-shrink-0 flex items-center justify-between px-6 py-4 cyber-panel z-20 shadow-[0_4px_25px_rgba(0,243,255,0.15)]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-none bg-[#ff003c]/20 border border-[#ff003c] text-[#ff003c] flex items-center justify-center font-bold shadow-[0_0_10px_rgba(255,0,60,0.5)]">
            <Eye size={16} />
          </div>
          <div>
            <h1 className="text-[16px] font-bold tracking-widest text-[#00f3ff] uppercase cyber-glitch">Panopticon Tracker</h1>
            <p className="text-[10px] text-zinc-400 tracking-[0.2em] uppercase font-semibold">Raw Reality Stream</p>
          </div>
        </div>
        <button 
          onClick={requestJudgment}
          disabled={judging || nodes.length === 0}
          className="flex items-center gap-2 cyber-btn hover:-translate-y-1 transition-transform px-4 py-2 text-xs disabled:opacity-50 disabled:translate-y-0 disabled:hover:shadow-none"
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
          className="lg:w-[400px] flex-shrink-0 flex flex-col cyber-card relative"
        >
          <div className="p-5 border-b border-[#00f3ff]/20 flex items-center justify-between bg-[#050510]">
            <div className="flex items-center gap-2 text-[#00f3ff]">
              <Cpu size={16} />
              <span className="text-xs font-bold uppercase tracking-widest">Active Analysis</span>
            </div>
            {judging && <div className="w-2 h-2 bg-[#ff003c] rounded-full animate-pulse shadow-[0_0_10px_#ff003c]" />}
          </div>
          <div className="flex-1 p-6 relative flex flex-col items-center justify-center custom-scrollbar overflow-y-auto">
            <AnimatePresence mode="wait">
              {judging && !judgment ? (
                <motion.div 
                  key="loading"
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className="flex flex-col items-center gap-4 text-[#ff003c]/80"
                >
                  <Activity size={32} className="animate-pulse text-[#00f3ff] drop-shadow-[0_0_10px_#00f3ff]" />
                  <span className="text-xs uppercase tracking-widest font-semibold flex items-center gap-2 text-[#00f3ff]">Scanning matrix...</span>
                </motion.div>
              ) : judgment ? (
                <motion.div 
                  key="judgment"
                  initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring' }}
                  className="w-full h-full"
                >
                  <p className="text-sm text-[#00f3ff] leading-relaxed font-mono whitespace-pre-wrap">{judgment}</p>
                </motion.div>
              ) : (
                <motion.div key="empty" className="text-[#00f3ff]/40 font-mono text-xs uppercase tracking-widest">Awaiting telemetry datastream...</motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>

        {/* RIGHT PANEL: RAW FEED */}
        <motion.div 
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          className="lg:flex-1 flex flex-col cyber-card relative"
        >
          <div className="p-4 border-b border-[#00f3ff]/20 flex items-center justify-between text-[#00f3ff] bg-[#050510]">
            <div className="flex items-center gap-2">
              <Activity size={18} className="text-[#ff003c]" />
              <span className="text-sm font-bold uppercase tracking-widest text-[#00f3ff]">Raw Log Stream</span>
            </div>
            <span className="text-[10px] bg-[#00f3ff]/10 text-[#00f3ff] border border-[#00f3ff]/30 px-2 py-1 uppercase tracking-widest font-bold">
              {nodes.length} Entities
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-6 custom-scrollbar bg-[#020205]">
            {loadingFeed ? (
              <div className="flex justify-center py-10"><Loader2 className="animate-spin text-[#00f3ff]" /></div>
            ) : nodes.length === 0 ? (
              <div className="text-center text-[#ff003c] font-mono text-xs py-10 uppercase tracking-widest cyber-glitch">No tracked data found. Matrix barren.</div>
            ) : (
              <div className="flex flex-col gap-4">
                {nodes.map((node, idx) => (
                  <motion.div 
                    initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: idx * 0.05 }}
                    key={node.id} 
                    className="flex flex-col text-xs bg-[#0a0a15] border border-[#00f3ff]/20 p-4 font-mono hover:border-[#ff003c] hover:shadow-[0_0_15px_rgba(255,0,60,0.2)] transition-all group relative overflow-hidden"
                  >
                    <div className="absolute top-0 right-0 w-16 h-[1px] bg-[#00f3ff] shadow-[0_0_10px_#00f3ff]" />
                    <div className="flex justify-between items-start mb-2">
                      <div className="bg-[#ff003c] text-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest shadow-[0_0_8px_rgba(255,0,60,0.6)]">
                        {node.type?.replace('type.', '') || 'SYS_EVENT'}
                      </div>
                      <span className="text-[10px] text-[#00f3ff]/60 font-semibold">{new Date(node.start_time || node.timestamp || Date.now()).toLocaleTimeString()}</span>
                    </div>
                    
                    <span className="text-white text-sm font-semibold mb-3">{node.label}</span>
                    
                    {node.raw_data && Object.keys(node.raw_data).length > 0 && (
                      <div className="p-3 bg-[#050510] border border-[#ff003c]/20 border-l-2 border-l-[#ff003c] overflow-x-auto text-[11px] text-[#00f3ff]/80 leading-relaxed group-hover:bg-[#08081a] relative z-10">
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
