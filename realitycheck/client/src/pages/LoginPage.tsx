import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import toast from 'react-hot-toast';
import { Loader2, Eye, EyeOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

type AuthTab = 'login' | 'signup';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { session } = useAuth();
  
  // Decide initial tab based on path. E.g. /signup -> 'signup' tab
  const isSignupRoute = location.pathname === '/signup';
  const [tab, setTab] = useState<AuthTab>(isSignupRoute ? 'signup' : 'login');
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  // Sync tab state with route without full page reload
  useEffect(() => {
    if (tab === 'login' && location.pathname !== '/login') {
      navigate('/login', { replace: true });
    } else if (tab === 'signup' && location.pathname !== '/signup') {
      navigate('/signup', { replace: true });
    }
  }, [tab, navigate, location.pathname]);

  // If already authenticated, redirect immediately
  if (session) {
    navigate('/dashboard', { replace: true });
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);

    try {
      if (tab === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          if (error.message.includes('Invalid login credentials')) {
            toast.error('Invalid credentials');
          } else if (error.message.toLowerCase().includes('network')) {
            toast.error('Network error — check your connection');
          } else {
            toast.error(error.message);
          }
          return;
        }
        toast.success('Welcome back!');
        navigate('/dashboard', { replace: true });
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) {
          if (error.message.includes('already registered') || error.message.includes('already in use')) {
            toast.error('Email already in use');
          } else if (error.message.toLowerCase().includes('network')) {
            toast.error('Network error — check your connection');
          } else {
            toast.error(error.message);
          }
          return;
        }
        toast.success('Account created! Check your email to confirm.');
        setTab('login');
      }
    } catch {
      toast.error('Network error — check your connection');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/dashboard`,
        },
      });
      if (error) {
        toast.error(error.message);
      }
    } catch {
      toast.error('Network error — check your connection');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <motion.div 
        className="login-card"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
      >
        <div className="login-header">
          <motion.h1 
            className="login-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            Reality<span>Check</span>
          </motion.h1>
          <motion.p 
            className="login-subtitle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
          >
            Track goals. Reflect honestly. Grow.
          </motion.p>
        </div>

        <div className="login-tabs">
          <div 
            className={`login-tab-indicator ${tab === 'signup' ? 'right' : 'left'}`} 
            style={{ 
              width: '50%', 
              transform: tab === 'signup' ? 'translateX(100%)' : 'translateX(0)',
              transition: 'transform 0.3s cubic-bezier(0.5, 0, 0, 1)'
            }} 
          />
          <button
            type="button"
            className={`login-tab ${tab === 'login' ? 'active' : ''}`}
            onClick={() => setTab('login')}
          >
            Log In
          </button>
          <button
            type="button"
            className={`login-tab ${tab === 'signup' ? 'active' : ''}`}
            onClick={() => setTab('signup')}
          >
            Sign Up
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.form 
            key={tab}
            onSubmit={handleSubmit} 
            className="login-form"
            initial={{ opacity: 0, x: tab === 'login' ? -10 : 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: tab === 'login' ? 10 : -10 }}
            transition={{ duration: 0.2 }}
          >
            <div className="input-block">
              <label htmlFor="input-email" className="input-label">Email</label>
              <div className="input-group">
                <input
                  id="input-email"
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="input-block">
              <label htmlFor="input-password" className="input-label">Password</label>
              <div className="input-group">
                <input
                  id="input-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                />
                <button
                  type="button"
                  className="toggle-password"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? (
                <Loader2 size={18} className="spin" />
              ) : tab === 'login' ? (
                'Log In'
              ) : (
                'Create Account'
              )}
            </button>
          </motion.form>
        </AnimatePresence>

        <div className="login-divider">
          <span>or continue with</span>
        </div>

        <button
          className="btn-google"
          onClick={handleGoogleLogin}
          disabled={busy}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" className="google-icon">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
          </svg>
          Google
        </button>
      </motion.div>
    </div>
  );
}
