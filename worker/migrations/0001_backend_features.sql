-- Migration 0001: Public rooms, Daily OSCE Challenge, Crowd Difficulty Analytics, Shared Decks, Progress Sync

CREATE TABLE IF NOT EXISTS public_rooms (
  room_code TEXT PRIMARY KEY,
  host_name TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  deck_label TEXT NOT NULL,
  mode TEXT NOT NULL,
  station_count INTEGER NOT NULL,
  station_duration_sec INTEGER NOT NULL,
  participant_count INTEGER NOT NULL,
  max_players INTEGER NOT NULL,
  phase TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_public_rooms_expires_at
  ON public_rooms (expires_at);

CREATE TABLE IF NOT EXISTS daily_attempts (
  id TEXT PRIMARY KEY,
  day_key TEXT NOT NULL,
  mode TEXT NOT NULL,
  player_name TEXT NOT NULL,
  avatar_gif_id TEXT,
  correct_count INTEGER NOT NULL,
  total_questions INTEGER NOT NULL,
  score10 REAL NOT NULL,
  duration_sec INTEGER NOT NULL,
  submitted_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_daily_attempts_leaderboard
  ON daily_attempts (day_key, mode, correct_count DESC, duration_sec ASC, submitted_at ASC);

CREATE TABLE IF NOT EXISTS item_difficulty_stats (
  item_key TEXT PRIMARY KEY,
  image_path TEXT NOT NULL,
  detail_num INTEGER NOT NULL,
  station_title TEXT NOT NULL,
  correct_answer TEXT NOT NULL,
  total_attempts INTEGER NOT NULL,
  wrong_count INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_item_difficulty_stats_ranking
  ON item_difficulty_stats (total_attempts, wrong_count DESC);

CREATE TABLE IF NOT EXISTS shared_decks (
  deck_code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  author_name TEXT NOT NULL,
  station_count INTEGER NOT NULL,
  total_detail_count INTEGER NOT NULL,
  metadata_json TEXT NOT NULL,
  downloads INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shared_decks_expires_at
  ON shared_decks (expires_at);

CREATE TABLE IF NOT EXISTS shared_deck_images (
  deck_code TEXT NOT NULL,
  station_id TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data_b64 TEXT NOT NULL,
  PRIMARY KEY (deck_code, station_id)
);

CREATE TABLE IF NOT EXISTS progress_sync_snapshots (
  sync_code TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL,
  session_count INTEGER NOT NULL,
  review_count INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_progress_sync_expires_at
  ON progress_sync_snapshots (expires_at);
