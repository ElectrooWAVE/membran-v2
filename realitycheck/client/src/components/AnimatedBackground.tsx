import { motion } from 'framer-motion';

export default function AnimatedBackground() {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden bg-black pointer-events-none">
      
      {/* Deep Space Background Layer */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-zinc-900 via-black to-black opacity-80" />

      {/* Floating Aurora Blob 1 (Purple) */}
      <motion.div
        className="absolute w-[800px] h-[800px] rounded-full mix-blend-screen filter blur-[100px] opacity-40"
        style={{
          background: 'radial-gradient(circle, rgba(139,92,246,0.5) 0%, rgba(0,0,0,0) 70%)',
          top: '-10%',
          left: '-10%',
        }}
        animate={{
          x: [0, 100, 0, -100, 0],
          y: [0, 50, 100, 50, 0],
          scale: [1, 1.1, 1, 0.9, 1],
        }}
        transition={{
          duration: 20,
          repeat: Infinity,
          ease: 'linear',
        }}
      />

      {/* Floating Aurora Blob 2 (Emerald/Teal) */}
      <motion.div
        className="absolute w-[600px] h-[600px] rounded-full mix-blend-screen filter blur-[100px] opacity-30"
        style={{
          background: 'radial-gradient(circle, rgba(16,185,129,0.5) 0%, rgba(0,0,0,0) 70%)',
          bottom: '10%',
          right: '-10%',
        }}
        animate={{
          x: [0, -120, 0, 120, 0],
          y: [0, -80, -40, -80, 0],
          scale: [1, 1.2, 1, 1.1, 1],
        }}
        transition={{
          duration: 25,
          repeat: Infinity,
          ease: 'linear',
        }}
      />

      {/* Floating Aurora Blob 3 (Amber/Gold) */}
      <motion.div
        className="absolute w-[500px] h-[500px] rounded-full mix-blend-screen filter blur-[120px] opacity-20"
        style={{
          background: 'radial-gradient(circle, rgba(245,158,11,0.4) 0%, rgba(0,0,0,0) 70%)',
          top: '40%',
          left: '40%',
        }}
        animate={{
          x: [0, 80, -80, 0],
          y: [0, -100, 100, 0],
        }}
        transition={{
          duration: 18,
          repeat: Infinity,
          ease: 'linear',
        }}
      />

      {/* Noise Texture Overlay (adds premium matte finish) */}
      <div 
        className="absolute inset-0 opacity-[0.03] mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")`,
        }}
      />

    </div>
  );
}
