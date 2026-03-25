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

// ── Start ─────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚀 RealityCheck server running on port ${PORT}`);
  registerNightlyJob();
});

export default app;
