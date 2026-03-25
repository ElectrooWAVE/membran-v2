-- Part B: Heat Map Caching Table
-- Run this in the Supabase SQL Editor

CREATE TABLE IF NOT EXISTS day_scores (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  score NUMERIC NOT NULL,
  color TEXT NOT NULL CHECK (color IN ('green', 'amber', 'red', 'gray')),
  computed_at TIMESTAMPTZ DEFAULT NOW(),
  
  -- Prevent multiple cached scores for the same user on the same date
  UNIQUE(user_id, date)
);

ALTER TABLE day_scores ENABLE ROW LEVEL SECURITY;

-- Allow users to manage their own scores
CREATE POLICY "Users own day scores" 
  ON day_scores 
  FOR ALL 
  USING (auth.uid() = user_id);
