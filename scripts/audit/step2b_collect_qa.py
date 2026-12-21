#!/usr/bin/env python3
"""Step 2b: Collect QA candidates from workflow_review outputs.

Collects:
- 100% of items with confidence == 'uncertain'
- 100% of items with action in ('remove', 'redirect')
- Any items failing deterministic quality checks
- Stratified random audit sample of 250 high-confidence keep/fix items across all letters
Also attaches expanded raw_hints from dictionary_raw.txt/dict_fixed.txt.
"""
from __future__ import annotations

import json
import random
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "scripts" / "audit" / "work"
IN_DIR = WORK / "in"
OUT_DIR = WORK / "out"
QA_IN_DIR = WORK / "qa_in"
RAW_PATH = ROOT / "dictionary_raw.txt"
FIXED_PATH = ROOT / "dict_fixed.txt"

VALID_START = set("abçdeäfghijžklmnňoöprsştuüwyýz") - {"ň"}
INVALID_TK_RE = re.compile(r"[cvqxCVQX()=,/\[\]]")
LATIN_RE = re.compile(r"[A-Za-z]")
MT_ARTIFACT_RE = re.compile(r"(?:گرم مورد|گرم شی|آنات|ربات\s|مدت\)|آشپزی\)|گرم\.)")
FA_INF_RE = re.compile(
    r"(?:ادن|یدن|ندن|ردن|شتن|فتن|ختن|ستن|متن|شدن|کردن|بودن|دادن|گرفتن|گذاشتن|"
    r"آوردن|زدن|بردن|خواندن|ماندن|رفتن|آمدن|دیدن|دانستن|توانستن|خواستن)$"
)
FA_CONJ_RE = re.compile(r"(?:کنید|شوید|باشید|دهید|بگیرید|می‌کند|می کند|می‌کنند|می کنند)$")

BATCH_SIZE = 70


def load_orig_by_id() -> dict[str, dict]:
    out: dict[str, dict] = {}
    for p in sorted(IN_DIR.glob("batch_*.json")):
        for e in json.loads(p.read_text(encoding="utf-8")):
            out[e["id"]] = e
    return out


def slugify(tk: str) -> str:
    s = unicodedata.normalize("NFC", tk).lower().strip()
    s = re.sub(r"\s+", "-", s)
    s = re.sub(r"-+", "-", s).strip("-")
    return s


def main() -> None:
    QA_IN_DIR.mkdir(parents=True, exist_ok=True)
    for old in QA_IN_DIR.glob("qa_*.json"):
        old.unlink()

    orig = load_orig_by_id()
    reviewed: dict[str, dict] = {}
    missing_batches = []
    for p in sorted(IN_DIR.glob("batch_*.json")):
        out_p = OUT_DIR / p.name
        if not out_p.exists():
            missing_batches.append(p.name)
            continue
        data = json.loads(out_p.read_text(encoding="utf-8"))
        for item in data.get("items") or []:
            reviewed[item["id"]] = item

    print(f"LOADED_REVIEWED={len(reviewed)} ORIG={len(orig)} MISSING_BATCHES={len(missing_batches)}")
    if missing_batches:
        print("MISSING:", missing_batches[:20])

    # Load raw lines for expanded context
    raw_lines = []
    if RAW_PATH.exists():
        raw_lines = [ln.strip() for ln in RAW_PATH.read_text(encoding="utf-8", errors="ignore").splitlines()]

    def find_raw_context(tk: str, eid: str) -> list[str]:
        if not raw_lines:
            return []
        key = unicodedata.normalize("NFC", tk).lower().split()[0][:18]
        hits = []
        for i, ln in enumerate(raw_lines):
            if key and ln.lower().startswith(key):
                lo = max(0, i - 1)
                hi = min(len(raw_lines), i + 2)
                hits.append(" | ".join(raw_lines[lo:hi])[:240])
                if len(hits) >= 2:
                    break
        return hits

    valid_target_ids = set()
    for item in reviewed.values():
        if item.get("action") in ("keep", "fix"):
            valid_target_ids.add(slugify(item.get("tk") or item["id"]))
            valid_target_ids.add(item["id"])

    reasons: dict[str, list[str]] = defaultdict(list)
    by_letter_pool: dict[str, list[str]] = defaultdict(list)
    stats = Counter()

    for eid, item in reviewed.items():
        act = item.get("action")
        conf = item.get("confidence")
        tk = unicodedata.normalize("NFC", (item.get("tk") or "").strip())
        en = (item.get("en") or "").strip()
        fa = (item.get("fa") or "").strip()
        pos = item.get("pos") or ""
        senses = item.get("senses") or []

        stats[f"action:{act}"] += 1
        stats[f"conf:{conf}"] += 1

        if conf == "uncertain":
            reasons[eid].append("uncertain")
        if act in ("remove", "redirect"):
            reasons[eid].append(f"action_{act}")
            if act == "redirect":
                dst = slugify(item.get("redirect_to") or "")
                if not dst or dst not in valid_target_ids:
                    reasons[eid].append("dangling_redirect")
        else:
            if not tk or tk.lower()[0] not in VALID_START:
                reasons[eid].append("invalid_start_letter")
            if INVALID_TK_RE.search(tk):
                reasons[eid].append("invalid_tk_char")
            if not en or not fa or not senses:
                reasons[eid].append("empty_field")
            if LATIN_RE.search(fa):
                reasons[eid].append("latin_in_fa")
            if MT_ARTIFACT_RE.search(fa):
                reasons[eid].append("mt_artifact_fa")
            if FA_CONJ_RE.search(fa):
                reasons[eid].append("conjugated_fa")
            if pos == "noun" and FA_INF_RE.search(fa) and len(fa.split()) <= 2:
                reasons[eid].append("noun_with_infinitive_fa")
            if pos == "verb" and not any(x in fa for x in ("دن", "تن")):
                reasons[eid].append("verb_without_infinitive_fa")
            if conf == "high" and eid not in reasons:
                by_letter_pool[tk.lower()[0]].append(eid)

    # Stratified random sample of 250 high-confidence keep/fix entries
    rng = random.Random(20261221)
    letters = sorted(by_letter_pool.keys())
    sample_ids: list[str] = []
    per_letter = max(4, 250 // max(1, len(letters)))
    for L in letters:
        pool = by_letter_pool[L]
        rng.shuffle(pool)
        sample_ids.extend(pool[:per_letter])
    if len(sample_ids) < 250:
        rest = [eid for L in letters for eid in by_letter_pool[L] if eid not in set(sample_ids)]
        rng.shuffle(rest)
        sample_ids.extend(rest[: 250 - len(sample_ids)])
    for eid in sample_ids[:250]:
        reasons[eid].append("random_audit_sample")

    qa_items = []
    for eid, rlist in sorted(reasons.items()):
        it = reviewed[eid]
        o = orig.get(eid, {})
        qa_items.append({
            "id": eid,
            "qa_reasons": rlist,
            "original": {"tk": o.get("tk"), "en": o.get("en"), "fa": o.get("fa"), "raw_hints": o.get("raw_hints", [])},
            "reviewed": it,
            "expanded_raw": find_raw_context(it.get("tk") or o.get("tk") or eid, eid),
        })

    # Write shards
    n_shards = 0
    for i in range(0, len(qa_items), BATCH_SIZE):
        chunk = qa_items[i : i + BATCH_SIZE]
        (QA_IN_DIR / f"qa_{n_shards:03d}.json").write_text(json.dumps(chunk, ensure_ascii=False), encoding="utf-8")
        n_shards += 1

    print("STATS:", dict(stats.most_common()))
    print(f"QA_ITEMS={len(qa_items)} QA_SHARDS={n_shards}")
    reason_counts = Counter(r for rl in reasons.values() for r in rl)
    for k, v in reason_counts.most_common():
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main()
