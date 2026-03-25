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
    } catch (e: any) {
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

  return (
    <div style={{
      background: 'var(--rc-bg-deep)',
      border: '1px solid var(--rc-border-subtle)',
      borderRadius: '8px',
      padding: '16px',
      position: 'relative',
    }}>
      {/* Accent bar */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '2px', background: 'linear-gradient(90deg, var(--rc-neon-amber), var(--rc-neon-cyan))', borderRadius: '8px 8px 0 0' }} />
      
      <div className="flex items-center gap-2 mb-3 pb-2" style={{ borderBottom: '1px solid var(--rc-border-subtle)' }}>
        <Zap size={14} style={{ color: 'var(--rc-neon-amber)' }} />
        <h3 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '10px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--rc-text-accent)', fontWeight: 500 }}>Daily Protocol</h3>
        {loading && <Loader2 size={12} className="animate-spin ml-auto" style={{ color: 'var(--rc-neon-cyan)' }} />}
      </div>

      <div className="space-y-4">
        {/* Morning Node */}
        <div className="flex items-stretch gap-3">
          <div className="flex flex-col items-center">
            <div className="p-1.5 flex items-center justify-center rounded-md border transition-all" style={{
              ...(morning 
                ? { background: 'rgba(57,255,111,0.1)', borderColor: 'var(--rc-neon-green)', color: 'var(--rc-neon-green)', boxShadow: 'var(--rc-glow-green)' }
                : { background: 'rgba(0,245,228,0.05)', borderColor: 'rgba(0,245,228,0.2)', color: 'var(--rc-text-tertiary)' })
            }}>
              {morning ? <Check size={12} strokeWidth={3} /> : <Sun size={12} />}
            </div>
            <div style={{ width: '1px', height: '100%', marginTop: '8px', background: morning ? 'rgba(57,255,111,0.3)' : 'rgba(0,245,228,0.1)' }} />
          </div>
          
          <div className="flex-1 pb-2">
            <div className="flex items-center justify-between">
              <h4 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '9px', letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 600, color: morning ? 'var(--rc-neon-green)' : 'var(--rc-text-secondary)' }}>Morning Alignment</h4>
            </div>
            {!morning ? (
              <div className="mt-2 text-left">
                <p style={{ fontSize: '10px', color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', marginBottom: '8px', lineHeight: 1.5 }}>Awaiting 7 AM broadcast or manual synchronization.</p>
                <button 
                  onClick={manualMorningOverride} 
                  disabled={logging} 
                  className="cyber-btn py-1 px-3 flex items-center gap-1.5 disabled:opacity-40 transition-opacity"
                  style={{ fontSize: '10px', fontFamily: 'var(--rc-font-display)', letterSpacing: '0.1em', textTransform: 'uppercase' }}
                >
                  {logging ? <Loader2 size={10} className="animate-spin" /> : <><Zap size={10}/> Override</>}
                </button>
              </div>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {morning.top_3_goals.map((g, i) => (
                  <li key={i} style={{ fontSize: '11px', color: 'var(--rc-text-secondary)', fontFamily: 'var(--rc-font-display)', lineHeight: 1.5, paddingLeft: '8px', borderLeft: '2px solid rgba(0,245,228,0.2)', wordBreak: 'break-word' as const }}>{g}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Evening Node */}
        <div className="flex items-start gap-3">
          <div className="flex flex-col items-center">
            <div className="p-1.5 flex items-center justify-center rounded-md border transition-all" style={{
              ...(evening 
                ? { background: 'rgba(155,92,255,0.1)', borderColor: 'var(--rc-neon-violet)', color: 'var(--rc-neon-violet)', boxShadow: 'var(--rc-glow-violet)' }
                : { background: 'rgba(155,92,255,0.05)', borderColor: 'rgba(155,92,255,0.2)', color: 'var(--rc-text-tertiary)' })
            }}>
              {evening ? <Check size={12} strokeWidth={3} /> : <Moon size={12} />}
            </div>
          </div>
          
          <div className="flex-1">
            <h4 style={{ fontFamily: 'var(--rc-font-display)', fontSize: '9px', letterSpacing: '0.15em', textTransform: 'uppercase', fontWeight: 600, color: evening ? 'var(--rc-neon-violet)' : 'var(--rc-text-secondary)' }}>Evening Reflection</h4>
            {evening ? (
              <p style={{ marginTop: '4px', fontSize: '11px', color: 'var(--rc-text-primary)', fontFamily: 'var(--rc-font-display)', wordBreak: 'break-word' as const }}>{evening.reflection_text || `Acknowledged.`}</p>
            ) : (
              <p style={{ marginTop: '4px', fontSize: '10px', color: 'var(--rc-text-tertiary)', fontFamily: 'var(--rc-font-display)', lineHeight: 1.5 }}>Pending 21:30 status pulse.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
