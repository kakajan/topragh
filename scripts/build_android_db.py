"""Build Android-ready SQLite FTS4 DB + AI Studio handoff data files from canonical entries."""
import json
import shutil
import sqlite3
import unicodedata
from pathlib import Path

from android_script_util import (
    TURKMEN_LETTER_ORDER,
    count_syllables,
    fold_turkmen,
    latin_to_perso_arabic,
    normalize_perso_arabic,
    vowel_harmony,
)

ROOT = Path(__file__).resolve().parent.parent
CANONICAL_JSON = ROOT / "data" / "canonical" / "entries.json"
STATS_JSON = ROOT / "data" / "canonical" / "stats.json"
OUT_DIR = ROOT / "android-handoff"
DB_PATH = OUT_DIR / "assets" / "databases" / "topragh.db"

SCHEMA_SQL = """-- Topragh Android Offline Dictionary Schema (SQLite + FTS4, compatible with Android API 24+ & Room @Fts4)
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
"""

SAMPLE_QUERIES_SQL = """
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
"""


def pick_diverse_samples(rows: list[dict]) -> list[dict]:
    by_id = {r["id"]: r for r in rows}
    priority_ids = [
        "toprak", "salam", "deňiz", "çörek", "çaý", "kitap", "ata", "ene",
        "öý", "gün", "watan", "zähmet", "affiks", "goşulma", "dine-ynanmaýan",
        "abadanlaşdyrmak", "žurnal", "şäher", "üzüm", "laçyn",
    ]
    picked = []
    seen = set()
    for pid in priority_ids:
        if pid in by_id and pid not in seen:
            picked.append(by_id[pid])
            seen.add(pid)
    # Add diverse edge cases: multi-pos, carpet/music/equestrian domains, mt_draft
    for pred in (
        lambda r: r["pos"] == "multi",
        lambda r: r["domain"] == "carpet",
        lambda r: r["domain"] == "equestrian",
        lambda r: r["fa_status"] != "reviewed",
    ):
        for r in rows:
            if r["id"] not in seen and pred(r):
                picked.append(r)
                seen.add(r["id"])
                break
    return picked[:24]


def main() -> None:
    entries = json.loads(CANONICAL_JSON.read_text(encoding="utf-8"))
    stats = json.loads(STATS_JSON.read_text(encoding="utf-8"))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    if DB_PATH.exists():
        DB_PATH.unlink()

    enriched = []
    letter_counts: dict[str, int] = {}
    for idx, e in enumerate(entries, start=1):
        tk = unicodedata.normalize("NFC", str(e.get("tk", "")).strip())
        letter = unicodedata.normalize("NFC", str(e.get("letter", "")).strip().lower())
        tk_arab = latin_to_perso_arabic(tk)
        fa = e.get("fa")
        origin = e.get("origin") or ("russian" if "russian_loanword" in (e.get("tags") or []) else "native")
        row = {
            "seq": idx,
            "id": str(e["id"]),
            "tk": tk,
            "tk_fold": fold_turkmen(tk),
            "tk_arab": tk_arab,
            "tk_arab_norm": normalize_perso_arabic(tk_arab),
            "letter": letter,
            "en": str(e.get("en", "") or ""),
            "fa": fa,
            "fa_norm": normalize_perso_arabic(fa or ""),
            "fa_status": str(e.get("fa_status", "missing")),
            "senses": e.get("senses") or [],
            "tags": e.get("tags") or [],
            "pos": e.get("pos"),
            "pos_list": e.get("pos_list"),
            "origin": origin,
            "usage": str(e.get("usage", "general")),
            "domain": e.get("domain"),
            "native_equivalent": e.get("native_equivalent"),
            "syllable_count": count_syllables(tk),
            "vowel_harmony": vowel_harmony(tk),
        }
        enriched.append(row)
        letter_counts[letter] = letter_counts.get(letter, 0) + 1

    conn = sqlite3.connect(DB_PATH)
    try:
        conn.executescript(SCHEMA_SQL)
        conn.executemany(
            """INSERT INTO entries VALUES (
                ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
            )""",
            [
                (
                    r["seq"], r["id"], r["tk"], r["tk_fold"], r["tk_arab"], r["tk_arab_norm"],
                    r["letter"], r["en"], r["fa"], r["fa_norm"], r["fa_status"],
                    json.dumps(r["senses"], ensure_ascii=False, separators=(",", ":")),
                    json.dumps(r["tags"], ensure_ascii=False, separators=(",", ":")),
                    r["pos"],
                    json.dumps(r["pos_list"], ensure_ascii=False, separators=(",", ":")) if r["pos_list"] else None,
                    r["origin"], r["usage"], r["domain"], r["native_equivalent"],
                    r["syllable_count"], r["vowel_harmony"],
                )
                for r in enriched
            ],
        )
        order_map = {ch: i for i, ch in enumerate(TURKMEN_LETTER_ORDER)}
        conn.executemany(
            "INSERT INTO letters VALUES (?,?,?)",
            [(ltr, order_map.get(ltr, 99), cnt) for ltr, cnt in sorted(letter_counts.items(), key=lambda kv: order_map.get(kv[0], 99))],
        )
        meta_rows = [
            ("db_version", "1"),
            ("updated_at", str(stats.get("updatedAt", ""))),
            ("total_entries", str(len(enriched))),
            ("reviewed_count", str(stats.get("reviewedCount", 0))),
            ("loanword_count", str(stats.get("loanwordCount", 0))),
            ("native_equivalent_count", str(stats.get("nativeEquivalentCount", 0))),
        ]
        conn.executemany("INSERT INTO meta VALUES (?,?)", meta_rows)
        conn.execute("INSERT INTO entries_fts(entries_fts) VALUES('rebuild')")
        conn.execute("ANALYZE")
        conn.commit()
        conn.execute("VACUUM")
    finally:
        conn.close()

    (OUT_DIR / "schema.sql").write_text(SCHEMA_SQL + SAMPLE_QUERIES_SQL, encoding="utf-8")
    samples = pick_diverse_samples(enriched)
    (OUT_DIR / "sample_entries.json").write_text(json.dumps(samples, ensure_ascii=False, indent=2), encoding="utf-8")

    # Copy lightweight brand assets for AI Studio / Android icon setup
    brand_dir = OUT_DIR / "brand"
    brand_dir.mkdir(parents=True, exist_ok=True)
    for fname in ("logo-mark.svg", "logo-badge.svg", "icon-512.png"):
        src = ROOT / "web" / "public" / fname
        if src.exists():
            shutil.copy2(src, brand_dir / fname)

    size_mb = DB_PATH.stat().st_size / (1024 * 1024)
    print(f"Built {DB_PATH} ({size_mb:.2f} MB) with {len(enriched)} entries, {len(letter_counts)} letters, {len(samples)} samples.")


if __name__ == "__main__":
    main()
