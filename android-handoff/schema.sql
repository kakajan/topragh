-- Topragh Android Offline Dictionary Schema (SQLite + FTS4, compatible with Android API 24+ & Room @Fts4)
PRAGMA foreign_keys = OFF;

CREATE TABLE entries (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  tk TEXT NOT NULL,
  tk_fold TEXT NOT NULL,
  tk_arab TEXT NOT NULL,
  tk_arab_norm TEXT NOT NULL,
  letter TEXT NOT NULL,
  en TEXT NOT NULL,
  fa TEXT,
  fa_norm TEXT NOT NULL,
  fa_status TEXT NOT NULL,
  senses_json TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  pos TEXT,
  pos_list_json TEXT,
  origin TEXT NOT NULL,
  usage TEXT NOT NULL,
  domain TEXT,
  native_equivalent TEXT,
  syllable_count INTEGER NOT NULL,
  vowel_harmony TEXT NOT NULL
);

CREATE VIRTUAL TABLE entries_fts USING fts4(
  content="entries",
  tk,
  tk_fold,
  tk_arab_norm,
  fa_norm,
  en,
  tokenize=unicode61
);

CREATE TABLE letters (
  letter TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  entry_count INTEGER NOT NULL
);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX idx_entries_id ON entries(id);
CREATE INDEX idx_entries_letter_seq ON entries(letter, seq);
CREATE INDEX idx_entries_tk_fold ON entries(tk_fold);
CREATE INDEX idx_entries_origin ON entries(origin);
CREATE INDEX idx_entries_fa_status ON entries(fa_status);
CREATE INDEX idx_entries_native_eq ON entries(native_equivalent);

-- === Recommended Fast Offline Queries for Kotlin/Android ===
-- 1. Instant FTS4 prefix search across Turkmen Latin, folded Latin, Perso-Arabic, Persian, and English:
--    (Pass normalized/folded query tokens ending with '*' e.g. 'toprak*' or 'چای*')
-- SELECT e.* FROM entries e
-- JOIN entries_fts f ON e.seq = f.docid
-- WHERE entries_fts MATCH :ftsQuery
-- ORDER BY
--   CASE
--     WHEN e.tk_fold = :exact THEN 0
--     WHEN e.tk_fold LIKE :prefix THEN 1
--     WHEN e.fa_norm LIKE :prefix THEN 2
--     WHEN e.fa_status = 'reviewed' THEN 3
--     ELSE 4
--   END,
--   length(e.tk),
--   e.seq
-- LIMIT 60;

-- 2. Browse by letter (paginated):
-- SELECT * FROM entries WHERE letter = :letter ORDER BY seq LIMIT :limit OFFSET :offset;

-- 3. Loanwords hub (with optional native equivalent):
-- SELECT * FROM entries WHERE origin IN ('russian', 'international') ORDER BY seq;

-- 4. Deterministic Word of the Day (same algorithm as web WordDiscovery.vue):
-- SELECT * FROM entries WHERE fa_status = 'reviewed' ORDER BY seq LIMIT 1 OFFSET :dailyIndex;

-- 5. Previous / Next word (O(1) by primary key):
-- SELECT * FROM entries WHERE seq IN (:seq - 1, :seq + 1);
