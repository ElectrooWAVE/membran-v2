export interface Goal {
  id: string;
  user_id: string;
  content: string;
  domain: string;
  week_tag: string;
  status: 'pending' | 'completed' | 'missed';
  membrain_memory_id?: string;
  created_at: string;
}

export interface BehavioralEvent {
  id: string;
  user_id: string;
  event_type: string;
  source: string;
  membrain_memory_id?: string;
  raw_data: Record<string, unknown>;
  timestamp: string;
}

export interface Simulation {
  id: string;
  user_id: string;
  source_week: string;
  scenario_json: Record<string, unknown>;
  committed: boolean;
}

export interface AppUsageStat {
  package: string;
  foregroundTimeMs: number;
  appName?: string;
}

export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}
