import { useEffect, useState, FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useNavigate } from 'react-router-dom';
import { fetchWithErrors } from '../lib/api';
import { useToast, Toast } from '../components/ui/Toast';

export default function Dashboard() {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const { toast, showToast, hideToast } = useToast();

  // Form State
  const [appCategory, setAppCategory] = useState('');
  const [targetHours, setTargetHours] = useState('');
  const [goalText, setGoalText] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        showToast('Session expired, please log in again', 'error');
        navigate('/login');
      } else {
        setUser(session.user);
        setLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        navigate('/login');
      } else {
        setUser(session.user);
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const handleGoalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    
    // Call our backend to ingest goal directly to MemBrain via API wrapper
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    
    const { data, error } = await fetchWithErrors<any>('http://localhost:3000/api/goals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
        appCategory,
        targetHoursPerDay: parseFloat(targetHours),
        goalText
      })
    }, true); // pass true for isMemBrain to handle 429/403 rules
    
    if (error) {
       showToast(error, 'error');
    } else if (data) {
       showToast("Goal successfully ingested to MemBrain!", 'success');
       setAppCategory('');
       setTargetHours('');
       setGoalText('');
    }
    
    setSubmitting(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-8">
         <div className="w-full max-w-4xl space-y-6">
           <div className="h-12 bg-slate-800 rounded-xl w-1/3 animate-pulse"></div>
           <div className="h-48 bg-slate-800 rounded-xl w-full animate-pulse"></div>
         </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 text-white p-4 md:p-8">
      {toast && <Toast message={toast.message} type={toast.type} onClose={hideToast} />}
      
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 md:mb-12 border-b border-slate-800 pb-4 gap-4">
          <div>
            <h1 className="text-3xl font-bold">RealityCheck</h1>
            <p className="text-slate-400 text-sm mt-1">Welcome back, {user?.email}</p>
          </div>
          <button 
            onClick={handleSignOut}
            className="bg-slate-800 hover:bg-slate-700 font-medium py-2 px-4 rounded-xl transition-colors text-sm"
          >
            Sign Out
          </button>
        </div>
        
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Goal Input Section */}
          <div className="bg-slate-800 p-6 rounded-xl border border-slate-700 shadow-xl">
            <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
              <span>🎯</span> Declare a Goal
            </h2>
            <form onSubmit={handleGoalSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1 text-slate-300">App Category or Name</label>
                <input 
                  type="text" 
                  className="w-full bg-slate-900 border border-slate-600 rounded-xl px-4 py-2 focus:outline-none focus:border-blue-500"
                  placeholder="e.g. Instagram, Social Media, Gaming"
                  value={appCategory}
                  onChange={(e) => setAppCategory(e.target.value)}
                  required
                />
              </div>
              
              <div>
                <label className="block text-sm font-medium mb-1 text-slate-300">Target Hours Per Day</label>
                <input 
                  type="number" 
                  step="0.5"
                  min="0"
                  max="24"
                  className="w-full bg-slate-900 border border-slate-600 rounded-xl px-4 py-2 focus:outline-none focus:border-blue-500"
                  placeholder="e.g. 1.5"
                  value={targetHours}
                  onChange={(e) => setTargetHours(e.target.value)}
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1 text-slate-300">Why does this matter?</label>
                <textarea 
                  className="w-full bg-slate-900 border border-slate-600 rounded-xl px-4 py-2 focus:outline-none focus:border-blue-500 min-h-24"
                  placeholder="I want to spend more time reading books instead of scrolling."
                  value={goalText}
                  onChange={(e) => setGoalText(e.target.value)}
                  required
                />
              </div>

              <button 
                type="submit" 
                disabled={submitting}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 px-4 rounded-xl transition-colors disabled:opacity-50 mt-4"
              >
                {submitting ? 'Committing Goal to AI Memory...' : 'Set Goal'}
              </button>
            </form>
          </div>

          {/* AI Insights Placeholder */}
          <div className="bg-slate-800 p-6 rounded-xl border border-slate-700 shadow-xl flex flex-col">
            <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
              <span>🧠</span> MemBrain Graph
            </h2>
            <div className="flex-grow flex items-center justify-center border-2 border-dashed border-slate-700 rounded-xl bg-slate-900/50 p-6 text-center">
              <div>
                <p className="text-slate-400 mb-2">No goals ingested yet.</p>
                <p className="text-sm text-slate-500">Your declared goals and screen time insights will appear here.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
