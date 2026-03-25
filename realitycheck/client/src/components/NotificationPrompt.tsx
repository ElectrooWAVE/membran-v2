import { useState } from 'react';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, X, Loader2 } from 'lucide-react';

const DISMISS_KEY = 'rc-notif-prompt-dismissed';

function isDismissedThisWeek(): boolean {
  const val = localStorage.getItem(DISMISS_KEY);
  if (!val) return false;
  const dismissed = new Date(val);
  const now = new Date();
  // Reset dismiss every 7 days
  return now.getTime() - dismissed.getTime() < 7 * 24 * 60 * 60 * 1000;
}

export default function NotificationPrompt() {
  const { isSubscribed, isSupported, subscribe, loading } = usePushNotifications();
  const [dismissed, setDismissed] = useState(isDismissedThisWeek());

  if (!isSupported || isSubscribed || dismissed) return null;

  const handleDismiss = () => {
    localStorage.setItem(DISMISS_KEY, new Date().toISOString());
    setDismissed(true);
  };

  return (
    <AnimatePresence>
      <motion.div
        className="notif-prompt"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.3 }}
      >
        <button className="notif-prompt-dismiss" onClick={handleDismiss} aria-label="Dismiss">
          <X size={14} />
        </button>

        <div className="notif-prompt-icon">
          <Bell size={24} />
        </div>

        <div className="notif-prompt-text">
          <h3 className="notif-prompt-title">Get your nightly report</h3>
          <p className="notif-prompt-body">
            RealityCheck sends you a behavioral analysis at 9 PM every day. No need to check the app — it comes to you.
          </p>
        </div>

        <button
          className="btn-primary notif-prompt-btn"
          onClick={subscribe}
          disabled={loading}
        >
          {loading ? <Loader2 size={16} className="spin" /> : <Bell size={16} />}
          Enable Notifications
        </button>
      </motion.div>
    </AnimatePresence>
  );
}
