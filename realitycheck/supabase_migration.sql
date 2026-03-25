-- ══════════════════════════════════════════════════════════════════
-- RealityCheck — Migration Script
-- Run this if you ALREADY have the old tables.
-- Safe to run multiple times.
-- ══════════════════════════════════════════════════════════════════

-- 1. Add UNIQUE constraint on simulations(user_id, source_week) if missing
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'simulations_user_id_source_week_key'
  ) THEN
    ALTER TABLE simulations ADD CONSTRAINT simulations_user_id_source_week_key UNIQUE(user_id, source_week);
  END IF;
END $$;

-- 2. Create the reports table (was missing from original schema)
CREATE TABLE IF NOT EXISTS reports (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  week_tag TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, week_tag)
);

ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users own reports" ON reports;
CREATE POLICY "Users own reports" ON reports FOR ALL USING (auth.uid() = user_id);
