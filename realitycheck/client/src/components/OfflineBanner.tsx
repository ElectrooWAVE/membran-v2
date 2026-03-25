import { useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { WifiOff, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export default function OfflineBanner() {
  const { isOnline } = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);

  // Reset dismissed state when going offline again
  if (!isOnline && dismissed) {
    setDismissed(false);
  }

  const show = !isOnline && !dismissed;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="offline-banner"
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -60, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        >
          <div className="offline-banner-content">
            <WifiOff size={16} />
            <span>You're offline — actions will sync when reconnected</span>
          </div>
          <button
            className="offline-banner-dismiss"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
