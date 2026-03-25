import { motion } from 'framer-motion';

export default function AnimatedBackground() {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none" style={{ backgroundColor: 'var(--rc-bg-void)' }}>
      
      {/* Subtle radial glow overlays */}
      <div 
        className="absolute inset-0"
        style={{
          background: [
            'radial-gradient(ellipse 80% 60% at 50% -20%, rgba(0,245,228,0.04) 0%, transparent 60%)',
            'radial-gradient(ellipse 60% 40% at 80% 100%, rgba(155,92,255,0.04) 0%, transparent 60%)',
          ].join(', '),
        }}
      />

      {/* Slow scanning line */}
      <motion.div
        className="absolute left-0 right-0 h-[1px]"
        style={{ 
          background: 'linear-gradient(90deg, transparent, rgba(0,245,228,0.3), transparent)',
        }}
        animate={{
          y: ['0vh', '100vh', '0vh'],
        }}
        transition={{
          duration: 12,
          repeat: Infinity,
          ease: 'linear',
        }}
      />

      {/* Noise Texture Overlay */}
      <div 
        className="absolute inset-0 opacity-[0.04] mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
        }}
      />

    </div>
  );
}
