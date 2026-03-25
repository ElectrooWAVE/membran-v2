import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import goalsRouter from './routes/goals';
import screenTimeRouter from './routes/screenTime';
import syncRouter from './routes/sync';
import telemetryRouter from './routes/telemetry';
import pushRouter from './routes/push';
import reportRoutes from './routes/report';
import graphRoutes from './routes/graph';
import simulationRouter from './routes/simulation';
import { registerNightlyJob } from './jobs/nightlyReport';
import { registerMorningCheckin } from './jobs/morningCheckin';
import { registerEveningReflection } from './jobs/eveningReflection';
import trackerRouter from './routes/tracker';
import checkinRouter from './routes/checkin';
import heatmapRouter from './routes/heatmap';
import chatRouter from './routes/chat';
import streaksRouter from './routes/streaks';
import scoreRouter from './routes/score';
import { registerStreakUpdater } from './jobs/streakUpdater';

const app = express();
const PORT = process.env.PORT ?? 3001;

// ── Middleware ─────────────────────────────────────────────────────
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

// ── Health check ──────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Routes ────────────────────────────────────────────────────────
app.use('/api/goals', goalsRouter);
app.use('/api/screen-time', screenTimeRouter);
app.use('/api/sync', syncRouter);
app.use('/api/telemetry', telemetryRouter);
app.use('/api/push', pushRouter);
app.use('/api/report', reportRoutes);
app.use('/api/simulation', simulationRouter);
app.use('/api/graph', graphRoutes);
app.use('/api/tracker', trackerRouter);
app.use('/api/checkin', checkinRouter);
app.use('/api/heatmap', heatmapRouter);
app.use('/api/chat', chatRouter);
app.use('/api/streaks', streaksRouter);
app.use('/api/score', scoreRouter);

// ── Start ─────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚀 RealityCheck server running on port ${PORT}`);
  registerNightlyJob();
  registerMorningCheckin();
  registerEveningReflection();
  registerStreakUpdater();
});

export default app;
