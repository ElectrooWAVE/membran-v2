import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Loader2, Zap, Check, Sun, Moon } from 'lucide-react';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL;

interface Goal {
  id: string;
  content: string;
}

interface Checkin {
  id: string;
  type: 'morning' | 'evening';
  top_3_goals: string[];
  energy_level: number;
  reflection_text: string | null;
}

export default function DailyRitual({ goals }: { goals: Goal[] }) {
  const { session } = useAuth();
  const token = session?.access_token ?? '';
  const [loading, setLoading] = useState(true);
  const [morning, setMorning] = useState<Checkin | null>(null);
  const [evening, setEvening] = useState<Checkin | null>(null);
  const [logging, setLogging] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetchTodayCheckin();
    // Refresh periodically
    const interval = setInterval(fetchTodayCheckin, 60000);
    return () => clearInterval(interval);
  }, [token]);

  const fetchTodayCheckin = async () => {
    try {
      const res = await fetch(`${API_URL}/api/checkin/today`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      setMorning(json.morning || null);
      setEvening(json.evening || null);
    } catch (e) {
      console.error("Failed to fetch ritual", e);
    } finally {
      setLoading(false);
    }
  };

  const manualMorningOverride = async () => {
    const currentGoals = goals.map(g => g.content);
    if (!currentGoals.length) {
      toast.error("Set at least one pending goal before running alignment.");
      return;
    }
    setLogging(true);
    try {
      const res = await fetch(`${API_URL}/api/checkin/morning`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ goals: currentGoals })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      toast.success("Morning Ritual Alignment Complete");
      fetchTodayCheckin();
    } catch (e: any) {
      toast.error(e.message || "Failed to execute ritual.");
    } finally {
      setLogging(false);
    }
  };

  // morning and evening are now state variables set directly from API

  return (
    <div className="bg-[#050510] border border-[#fcee0a]/30 p-4 focus-within:border-[#fcee0a] transition-colors relative isolate clip-path-polygon" style={{ clipPath: 'polygon(15px 0, 100% 0, 100% calc(100% - 15px), calc(100% - 15px) 100%, 0 100%, 0 15px)' }}>
      <div className="absolute top-0 right-0 w-2 h-full bg-[#fcee0a] shadow-[0_0_15px_#fcee0a]" />
      
      <div className="flex items-center gap-2 mb-3 pb-2 border-b border-[#fcee0a]/20">
        <Zap size={14} className="text-[#fcee0a]" />
        <h3 className="text-[#fcee0a] text-[11px] uppercase tracking-widest font-bold">Daily Protocol</h3>
        {loading && <Loader2 size={12} className="animate-spin text-[#fcee0a] ml-auto" />}
      </div>

      <div className="space-y-4">
        {/* Morning Node */}
        <div className="flex items-stretch gap-3">
          <div className="flex flex-col items-center">
            <div className={`p-1.5 flex items-center justify-center rounded-sm border transition-all ${
              morning ? 'bg-[#39ff14]/20 border-[#39ff14] text-[#39ff14] shadow-[0_0_8px_rgba(57,255,20,0.4)]' 
                      : 'bg-[#00f3ff]/10 border-[#00f3ff]/30 text-[#00f3ff]/50'
            }`}>
              {morning ? <Check size={12} strokeWidth={3} /> : <Sun size={12} />}
            </div>
            {/* Connecting line */}
            <div className={`w-px h-full mt-2 transition-colors ${morning ? 'bg-[#39ff14]/50' : 'bg-[#00f3ff]/20'}`} />
          </div>
          
          <div className="flex-1 pb-2">
            <div className="flex items-center justify-between">
              <h4 className={`text-[10px] font-bold uppercase tracking-widest ${morning ? 'text-[#39ff14]' : 'text-[#00f3ff]/70'}`}>Morning Alignment</h4>
            </div>
            {!morning ? (
              <div className="mt-2 text-left">
                <p className="text-[10px] text-white/40 font-mono mb-2 leading-tight">Awaiting 7 AM broadcast or manual synchronization.</p>
                <button 
                  onClick={manualMorningOverride} 
                  disabled={logging} 
                  className="cyber-btn danger !py-1 !px-3 font-bold text-[10px] tracking-wider uppercase flex items-center gap-1.5 opacity-80 hover:opacity-100 transition-opacity disabled:opacity-50"
                >
                  {logging ? <Loader2 size={10} className="animate-spin" /> : <><Zap size={10}/> Override</>}
                </button>
              </div>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {morning.top_3_goals.map((g, i) => (
                  <li key={i} className="text-[11px] text-[#00f3ff] font-mono leading-tight pl-2 border-l-2 border-[#00f3ff]/30 break-words">{g}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Evening Node */}
        <div className="flex items-start gap-3">
          <div className="flex flex-col items-center">
            <div className={`p-1.5 flex items-center justify-center rounded-sm border transition-all ${
              evening ? 'bg-[#ff003c]/20 border-[#ff003c] text-[#ff003c] shadow-[0_0_8px_rgba(255,0,60,0.4)]' 
                      : 'bg-[#ff003c]/10 border-[#ff003c]/30 text-[#ff003c]/50'
            }`}>
              {evening ? <Check size={12} strokeWidth={3} /> : <Moon size={12} />}
            </div>
          </div>
          
          <div className="flex-1">
            <h4 className={`text-[10px] font-bold uppercase tracking-widest ${evening ? 'text-[#ff003c]' : 'text-[#ff003c]/70'}`}>Evening Reflection</h4>
            {evening ? (
              <p className="mt-1 text-[11px] text-white font-mono break-words">{evening.reflection_text || `Acknowledged.`}</p>
            ) : (
              <p className="mt-1 text-[10px] text-white/40 font-mono leading-tight">Pending 21:30 status pulse.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
