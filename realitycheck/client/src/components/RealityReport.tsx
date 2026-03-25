import { useState, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { motion } from 'framer-motion';
import { Brain, RefreshCw, Loader2, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001';

interface ReportState {
  report: string | null;
  cached: boolean;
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

function getWeekDateRange(weekTag: string): string {
  const match = weekTag.match(/week\.(\d{4})-W(\d{2})/);
  if (!match) return weekTag;
  const year = parseInt(match[1]);
  const week = parseInt(match[2]);
  const jan1 = new Date(year, 0, 1);
  const dayOffset = (jan1.getDay() + 6) % 7;
  const startDate = new Date(jan1.getTime() + ((week - 1) * 7 - dayOffset) * 86400000);
  const endDate = new Date(startDate.getTime() + 6 * 86400000);
  const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(startDate)} – ${fmt(endDate)}, ${year}`;
}

/** Render report text, styling [mem_XXXXX] as accent badges */
function renderReport(text: string) {
  const parts = text.split(/(\[mem_[a-zA-Z0-9_-]+\])/g);
  return parts.map((part, i) => {
    if (/^\[mem_[a-zA-Z0-9_-]+\]$/.test(part)) {
      return (
        <span key={i} className="mem-badge">
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

export default function RealityReport() {
  const { session } = useAuth();
  const token = session?.access_token;
  const weekTag = getWeekTag();

  const [state, setState] = useState<ReportState>({
    report: null,
    cached: false,
    loading: false,
    error: null,
  });

  const fetchReport = useCallback(async () => {
    if (!token) return;

    setState((s) => ({ ...s, loading: true, error: null }));

    try {
      const res = await fetch(`${API_URL}/api/report?week=${weekTag}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();

      if (json.report) {
        setState({ report: json.report, cached: json.cached, loading: false, error: null });
      } else {
        setState({ report: null, cached: false, loading: false, error: json.error ?? 'Failed to generate report.' });
      }
    } catch {
      setState({ report: null, cached: false, loading: false, error: 'Network error — try again.' });
    }
  }, [token, weekTag]);

  const regenerate = useCallback(async () => {
    if (!token) return;

    // Clear cache first
    try {
      await fetch(`${API_URL}/api/report?week=${weekTag}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch { /* ignore */ }

    toast('Regenerating report…', { icon: '🔄' });
    fetchReport();
  }, [token, weekTag, fetchReport]);

  return (
    <section className="reality-report-section">
      <div className="reality-report-header">
        <div className="reality-report-title-row">
          <Brain size={20} className="report-icon" />
          <h2 className="section-title">Reality Report</h2>
        </div>
        <span className="report-week-subtitle">{getWeekDateRange(weekTag)}</span>
      </div>

      {!state.report && !state.loading && !state.error && (
        <div className="report-empty">
          <button className="btn-primary report-generate-btn" onClick={fetchReport}>
            <Sparkles size={16} /> Generate Reality Report
          </button>
          <p className="report-hint">
            Keep logging goals — your first report generates after 3+ days of data
          </p>
        </div>
      )}

      {state.loading && (
        <motion.div
          className="report-skeleton"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          <Loader2 size={20} className="spin" />
          <span>AI is analyzing your behavioral graph…</span>
          <div className="skeleton-lines">
            <div className="skeleton-line w-full" />
            <div className="skeleton-line w-3/4" />
            <div className="skeleton-line w-5/6" />
            <div className="skeleton-line w-2/3" />
          </div>
        </motion.div>
      )}

      {state.error && !state.loading && (
        <div className="report-error">
          <p>{state.error}</p>
          <button className="btn-primary" onClick={fetchReport}>
            Try Again
          </button>
        </div>
      )}

      {state.report && !state.loading && (
        <motion.div
          className="report-card"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <div className="report-card-top">
            {state.cached && <span className="report-cached-badge">Cached</span>}
            <button className="report-refresh-btn" onClick={regenerate} title="Regenerate">
              <RefreshCw size={14} />
            </button>
          </div>
          <div className="report-body">{renderReport(state.report)}</div>
        </motion.div>
      )}
    </section>
  );
}
