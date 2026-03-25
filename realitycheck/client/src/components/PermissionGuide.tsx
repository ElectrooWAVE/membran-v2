import { useState } from 'react';
import { getScreenTimeData, UsageStats } from '../lib/usageStats';
import { motion, AnimatePresence } from 'framer-motion';
import { Shield, ExternalLink, RefreshCw, X, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';

interface PermissionGuideProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function PermissionGuide({ open, onClose, onSuccess }: PermissionGuideProps) {
  const [retrying, setRetrying] = useState(false);

  const handleOpenSettings = async () => {
    try {
      await UsageStats.requestPermission();
    } catch {
      toast.error('Could not open settings');
    }
  };

  const handleRetry = async () => {
    setRetrying(true);
    try {
      const result = await getScreenTimeData();
      if (result.data && !result.error) {
        toast.success('Permission granted — screen time loaded!');
        onSuccess();
        onClose();
      } else {
        toast.error('Permission still not granted. Please follow the steps above.');
      }
    } catch {
      toast.error('Failed to check permission');
    } finally {
      setRetrying(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="permission-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="permission-modal"
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2 }}
          >
            <button className="permission-close" onClick={onClose}>
              <X size={18} />
            </button>

            <div className="permission-icon">
              <Shield size={32} />
            </div>

            <h2 className="permission-title">Usage Access Required</h2>
            <p className="permission-desc">
              RealityCheck needs usage access permission to track your screen time and help you reflect on your digital habits.
            </p>

            <ol className="permission-steps">
              <li>Tap <strong>"Open Settings"</strong> below</li>
              <li>Find <strong>"RealityCheck"</strong> in the list</li>
              <li>Toggle <strong>"Permit usage access"</strong> ON</li>
              <li>Return to the app</li>
            </ol>

            <div className="permission-actions">
              <button className="btn-primary" onClick={handleOpenSettings}>
                <ExternalLink size={16} /> Open Settings
              </button>
              <button className="btn-retry" onClick={handleRetry} disabled={retrying}>
                {retrying ? (
                  <Loader2 size={16} className="spin" />
                ) : (
                  <RefreshCw size={16} />
                )}
                I've enabled it — retry
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
