-- Additive migration for imd-picks-learning-private ONLY. Never run against imd-picks.
CREATE TABLE IF NOT EXISTS learning_import (
  request_id TEXT PRIMARY KEY, tx TEXT NOT NULL UNIQUE, block INTEGER NOT NULL,
  result_hash TEXT NOT NULL, events INTEGER NOT NULL CHECK(events BETWEEN 1 AND 14),
  result_size INTEGER NOT NULL CHECK(result_size BETWEEN 1 AND 16384),
  report_size INTEGER NOT NULL CHECK(report_size BETWEEN 0 AND 98304),
  status TEXT NOT NULL CHECK(status IN ('loading','pending','verified','withheld')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  next_at INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS learning_import_due ON learning_import(status,next_at,request_id);
CREATE TABLE IF NOT EXISTS learning_import_part (
  request_id TEXT NOT NULL REFERENCES learning_import(request_id),
  name TEXT NOT NULL CHECK(name IN ('result','report')),
  idx INTEGER NOT NULL CHECK(idx BETWEEN 0 AND 3),
  body BLOB NOT NULL CHECK(length(body) BETWEEN 1 AND 32768),
  PRIMARY KEY(request_id,name,idx)
);
CREATE TABLE IF NOT EXISTS learning_review_inbox (
  fixture_key TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES learning_delivery(request_id),
  review_json TEXT NOT NULL CHECK(length(review_json)<=8192),
  result_json TEXT NOT NULL CHECK(length(result_json)<=8192),
  status TEXT NOT NULL CHECK(status IN ('pending','verified','withheld')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  next_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS learning_review_due ON learning_review_inbox(status,next_at,fixture_key);
