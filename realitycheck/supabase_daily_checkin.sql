-- Part A: Database Migration for Daily Rituals
-- Run this in the Supabase SQL Editor

CREATE TABLE IF NOT EXISTS daily_checkins (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('morning', 'evening')),
  top_3_goals TEXT[],
  energy_level INTEGER CHECK (energy_level >= 1 AND energy_level <= 5),
  reflection_text TEXT,
  membrain_memory_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Prevent multiple checkins of the same type for the same user on the same date
  UNIQUE(user_id, date, type)
);

ALTER TABLE daily_checkins ENABLE ROW LEVEL SECURITY;

-- Allow users to manage their own checkins
CREATE POLICY "Users own checkins" 
  ON daily_checkins 
  FOR ALL 
  USING (auth.uid() = user_id);
