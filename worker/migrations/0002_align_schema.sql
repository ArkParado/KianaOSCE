-- Migration 0002: Replace empty legacy draft tables with canonical schema matching Worker handlers

DROP TABLE IF EXISTS public_rooms;
DROP TABLE IF EXISTS shared_decks;
DROP TABLE IF EXISTS daily_submissions;
DROP TABLE IF EXISTS detail_stats;
DROP TABLE IF EXISTS progress_sync;

CREATE TABLE public_rooms (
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

CREATE TABLE shared_decks (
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
