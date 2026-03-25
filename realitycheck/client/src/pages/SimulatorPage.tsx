import { useState, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { GitMerge, ArrowRight, Loader2, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

interface SimulationScenario {
  id: string;
  title: string;
  change: string;
  predictedOutcomes: string[];
  newGoals: string[];
}

interface SimState {
  scenarios: SimulationScenario[];
  committed: boolean;
  loading: boolean;
  error: string | null;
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

export default function SimulatorPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const token = session?.access_token;
  const weekTag = getWeekTag();

  const [state, setState] = useState<SimState>({
    scenarios: [],
    committed: false,
    loading: false,
    error: null,
  });

  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);

  const fetchSimulation = useCallback(async () => {
    console.log('[Simulator] Fetching simulation... token auth:', !!token);
    if (!token) return;

    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      console.log('[Simulator] Requesting:', `${API_URL}/api/simulation?week=${weekTag}`);
      const res = await fetch(`${API_URL}/api/simulation?week=${weekTag}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      console.log('[Simulator] API Response:', json);

      if (json.data && Array.isArray(json.data) && json.data.length > 0) {
        setState({ scenarios: json.data, committed: json.committed, loading: false, error: null });
      } else if (json.data && Array.isArray(json.data) && json.data.length === 0) {
        // If the API explicitly returns an empty array, surface it to the user so it's not a silent failure
        setState({ scenarios: [], committed: false, loading: false, error: 'AI generated zero timelines. Try generating again.' });
      } else {
        setState({ scenarios: [], committed: false, loading: false, error: json.error ?? 'Failed to load simulations' });
      }
    } catch (err) {
      console.error('[Simulator] Network Error:', err);
      setState({ scenarios: [], committed: false, loading: false, error: 'Network error generating simulations.' });
    }
  }, [token, weekTag]);

  const commitTimeline = async (id: string, newGoalsCount: number) => {
    if (!token) return;
    setCommitting(true);
    
    try {
      const res = await fetch(`${API_URL}/api/simulation/${id}/commit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ weekTag })
      });
      const json = await res.json();

      if (json.success) {
        toast.success(`Timeline committed! ${json.goalsCreated ?? newGoalsCount} new goals added to your dashboard`);
        setState(s => ({ ...s, committed: true }));
        setConfirmId(null);
        setTimeout(() => navigate('/dashboard'), 1500);
      } else {
        toast.error(json.error ?? 'Failed to commit timeline');
      }
    } catch {
      toast.error('Network error during commit');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="simulator-page">
      <header className="simulator-header">
        <div className="header-left">
          <h1 className="simulator-title">Alternate Reality Simulator</h1>
          <span className="week-badge">{weekTag.replace('week.', '')}</span>
          {state.committed && (
            <span className="badge badge-completed"><CheckCircle2 size={14} /> Timeline Active</span>
          )}
        </div>
        <button className="btn-secondary" onClick={() => navigate('/dashboard')}>
          Back to Dashboard
        </button>
      </header>

      {state.scenarios.length === 0 && !state.loading && !state.error && (
        <div className="sim-empty-state">
          <GitMerge size={48} className="sim-empty-icon" />
          <p>Model counterfactual timelines based on your current behavioral trajectory.</p>
          <button className="btn-primary" onClick={fetchSimulation}>
            Generate Simulations
          </button>
        </div>
      )}

      {state.loading && (
        <div className="sim-loading">
          <div className="gradient-spinner"></div>
          <p>AI is modeling alternate timelines based on your negative hubs...</p>
        </div>
      )}

      {state.error && !state.loading && (
        <div className="sim-error">
          <p>{state.error}</p>
          <button className="btn-primary" onClick={fetchSimulation}>Try Again</button>
        </div>
      )}

      {state.scenarios.length > 0 && !state.loading && (
        <div className="sim-cards-container">
          {state.scenarios.map((sc, i) => (
            <motion.div 
              key={sc.id} 
              className={`sim-card ${state.committed ? 'dimmed' : ''}`}
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ delay: i * 0.15 }}
            >
              <h3 className="sim-card-title">{sc.title}</h3>
              
              <div className="sim-section">
                <h4>What changes</h4>
                <p className="sim-change"><ArrowRight size={14} /> {sc.change}</p>
              </div>

              <div className="sim-section">
                <h4>Predicted outcomes</h4>
                <ul className="sim-outcomes">
                  {sc.predictedOutcomes?.map((o, idx) => (
                    <li key={idx}>{o}</li>
                  ))}
                </ul>
              </div>

              <div className="sim-section">
                <h4>New goals this would create</h4>
                <div className="sim-goals">
                  {sc.newGoals?.map((g, idx) => (
                    <span key={idx} className="sim-goal-pill">{g}</span>
                  ))}
                </div>
              </div>

              {confirmId === sc.id && !state.committed ? (
                <div className="sim-confirm-box">
                  <p>This will create {sc.newGoals.length} new goals for next week. Are you sure?</p>
                  <div className="sim-confirm-actions">
                    <button className="btn-secondary" onClick={() => setConfirmId(null)} disabled={committing}>Cancel</button>
                    <button className="btn-primary" onClick={() => commitTimeline(sc.id, sc.newGoals.length)} disabled={committing}>
                      {committing ? <Loader2 size={16} className="spin" /> : 'Confirm'}
                    </button>
                  </div>
                </div>
              ) : (
                <button 
                  className="btn-primary w-full sim-commit-btn"
                  onClick={() => setConfirmId(sc.id)}
                  disabled={state.committed}
                >
                  <GitMerge size={16} /> Commit to this timeline
                </button>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
