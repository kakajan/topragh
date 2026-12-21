#!/usr/bin/env python3
"""Step 1: Forensic pre-scan, raw-source hint recovery & alphabetical batching.

Reads data/canonical/entries.json, builds lookup indexes over dictionary_raw.txt
and dict_fixed.txt so truncated/OCR-damaged entries carry raw Peace Corps context,
flags deterministic anomalies, and shards all entries into ~95-item alphabetical
batches in scripts/audit/work/in/batch_NNN.json.
"""
from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ENTRIES_PATH = ROOT / "data" / "canonical" / "entries.json"
EN_WORDS_PATH = ROOT / "scripts" / "en-words.json"
RAW_PATH = ROOT / "dictionary_raw.txt"
FIXED_PATH = ROOT / "dict_fixed.txt"
WORK_DIR = ROOT / "scripts" / "audit" / "work"
IN_DIR = WORK_DIR / "in"
OUT_DIR = WORK_DIR / "out"

VALID_START = set("abçdeäfghijžklmnňoöprsştuüwyýz")
FOLD = str.maketrans("äçňñöşüýÿž", "acnnosuyyz")
BATCH_SIZE = 95

FA_INF_RE = re.compile(
    r"(?:ادن|یدن|ندن|ردن|شتن|فتن|ختن|ستن|متن|شدن|کردن|بودن|دادن|گرفتن|گذاشتن|"
    r"آوردن|زدن|بردن|خواندن|ماندن|رفتن|آمدن|دیدن|دانستن|توانستن|خواستن)$"
)
FA_CONJ_RE = re.compile(
    r"(?:کنید|شوید|باشید|دهید|بگیرید|بزنید|بیاورید|بگذارید|بروید|بیایید|"
    r"می‌کند|می کند|می‌کنند|می کنند|می‌شود|می شود|است|هست|بیا)$"
)
ABBR_EN_RE = re.compile(
    r"\b(?:smth|smb|sb|sth|syn|ant|lit|fig|obs|colloq|abbr|pl|sg|anat|bot|zool|"
    r"gram|ling|chem|math|phys|mus|mil|rel|hist|geog|med|arch|econ|tech)\.",
    re.I,
)
MT_ARTIFACT_FA_RE = re.compile(r"(?:ربات\s|انجیر|گرم\.|گرم مورد|گرم شی|آنات|مدت\)|آشپزی\)|\(ر\)|\(روسی\))")
LOAN_SUFFIX_RE = re.compile(
    r"(?:siýa|izm|ist|logiýa|grafiýa|metr|skop|fon|fiks|tor|sion|ator|ika|iýa|asiýa|osiýa|usiýa|graf|gram|teka)$"
)
TRUNC_EN_RE = re.compile(r"(?:-|\bto|\bof|\bon|\bin|\ba|\ban|\bthe|\band|\bor|\bwith|\bfor|\bfrom|\bi\.e\.)$", re.I)


def fold_tk(s: str) -> str:
    return unicodedata.normalize("NFC", s).lower().translate(FOLD).strip()


def load_raw_index() -> dict[str, list[str]]:
    idx: dict[str, list[str]] = defaultdict(list)
    if RAW_PATH.exists():
        lines = [ln.strip() for ln in RAW_PATH.read_text(encoding="utf-8", errors="ignore").splitlines()]
        for i, ln in enumerate(lines):
            if not ln:
                continue
            head = re.split(r"\s{2,}|\t", ln)[0].strip().lower()
            head_clean = re.sub(r"[\s=123().,!?:;]+$", "", head)
            if not head_clean or len(head_clean) > 45:
                continue
            ctx = ln
            if i + 1 < len(lines) and lines[i + 1] and (
                ln.endswith(("-", "of", "to", "a", "the", "in", "on", "for", "and", ","))
                or ln.count("(") > ln.count(")")
                or re.search(r"\b(?:anat|bot|zool|gram|med|fig)\.$", ln, re.I)
            ):
                ctx = f"{ln} || {lines[i + 1]}"
            if len(idx[head_clean]) < 3:
                idx[head_clean].append(ctx[:200])
            key_fold = fold_tk(head_clean)
            if key_fold != head_clean and len(idx[key_fold]) < 2:
                idx[key_fold].append(ctx[:200])
    return idx


def load_fixed_index() -> dict[str, str]:
    """Quick substring lookup pool from dict_fixed.txt."""
    if not FIXED_PATH.exists():
        return {}
    lines = FIXED_PATH.read_text(encoding="utf-8", errors="ignore").splitlines()
    idx: dict[str, str] = {}
    for ln in lines:
        for m in re.finditer(r"([a-zäöüýçşňžA-ZÄÖÜÝÇŞŇŽ]+)\s+(?=[^a-zäöüýçşňž]|$)", ln):
            w = m.group(1).lower()
            if w not in idx and len(w) >= 3:
                start = max(0, m.start() - 20)
                end = min(len(ln), m.start() + 120)
                idx[w] = ln[start:end].strip()
    return idx


def detect_flags(e: dict, en_words: set[str]) -> list[str]:
    flags: list[str] = []
    tk = unicodedata.normalize("NFC", e.get("tk") or "")
    tk_l = tk.lower().strip()
    en = (e.get("en") or "").strip()
    fa = (e.get("fa") or "").strip()
    letter = unicodedata.normalize("NFC", e.get("letter") or "").lower()
    tags = e.get("tags") or []

    if letter not in VALID_START or (tk_l and tk_l[0] not in VALID_START):
        flags.append("invalid_letter")
    if re.search(r"[cvqxCVQX]", tk):
        flags.append("non_tk_char")
    if re.match(r"^[vn]\s+", tk_l):
        flags.append("v_prefix_leak")
    if "(r" in tk_l or ")" in tk_l or "(" in tk_l:
        flags.append("paren_r_leak")
    if "=" in tk or "=" in en or "=" in fa:
        flags.append("sentence_fragment")
    if re.search(r"(?:^|\s)[123]$|\w[12]$", tk_l):
        flags.append("homonym_number")
    if "," in tk or "/" in tk or "[" in tk or "]" in tk or re.search(r"\d", tk):
        flags.append("comma_clump")
    if tk_l in en_words and not re.search(r"[äöüýçşňž]", tk_l):
        flags.append("english_headword_suspect")
    if (
        not en
        or not fa
        or en.count("(") != en.count(")")
        or bool(TRUNC_EN_RE.search(en))
        or re.match(r"^[a-z]+\)$", en.strip())
    ):
        flags.append("truncated_en")
    if ABBR_EN_RE.search(en) or MT_ARTIFACT_FA_RE.search(fa):
        flags.append("abbr_artifact")
    is_tk_verb = bool(re.search(r"(?:mak|mek)$", tk_l))
    is_fa_inf = bool(FA_INF_RE.search(fa))
    if not is_tk_verb and is_fa_inf and len(fa.split()) <= 2:
        flags.append("verb_pos_mismatch")
    if is_tk_verb and not is_fa_inf and not any(x in fa for x in ("کردن", "شدن", "دن", "تن")):
        flags.append("verb_pos_mismatch")
    if FA_CONJ_RE.search(fa):
        flags.append("conjugated_fa")
    if re.search(r"[A-Za-z]", fa):
        flags.append("latin_in_fa")
    if fa and en and fa.lower() == en.lower():
        flags.append("fa_equals_en")
    if "2." in en and len(e.get("senses") or []) <= 1:
        flags.append("unsplit_senses")
    if "russian_loanword" not in tags and LOAN_SUFFIX_RE.search(tk_l):
        flags.append("untagged_loanword_suspect")
    return flags


def main() -> None:
    IN_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for old in IN_DIR.glob("batch_*.json"):
        old.unlink()

    entries = json.loads(ENTRIES_PATH.read_text(encoding="utf-8"))
    en_words = set(w.lower() for w in json.loads(EN_WORDS_PATH.read_text(encoding="utf-8")))
    raw_idx = load_raw_index()
    fixed_idx = load_fixed_index()

    entries_sorted = sorted(
        entries,
        key=lambda e: (fold_tk(e.get("tk") or ""), unicodedata.normalize("NFC", e.get("id") or "")),
    )

    flag_counts: Counter[str] = Counter()
    enriched: list[dict] = []
    hint_count = 0
    for e in entries_sorted:
        flags = detect_flags(e, en_words)
        for f in flags:
            flag_counts[f] += 1
        tk_l = unicodedata.normalize("NFC", e["tk"]).lower().strip()
        tk_key = re.sub(r"[\s=123().,!?:;]+$", "", tk_l)
        hints: list[str] = []
        if flags:
            for k in (tk_key, fold_tk(tk_key), e["id"].replace("-", " ")):
                for h in raw_idx.get(k, []):
                    if h not in hints:
                        hints.append(h)
                if len(hints) >= 2:
                    break
            if len(hints) < 2 and tk_key in fixed_idx:
                hints.append("FIXED: " + fixed_idx[tk_key][:160])
        if hints:
            hint_count += 1
        item = {
            "id": e["id"],
            "tk": e["tk"],
            "en": e.get("en") or "",
            "fa": e.get("fa") or "",
            "senses": e.get("senses") or [],
            "tags": e.get("tags") or [],
            "fa_status": e.get("fa_status") or "mt_draft",
        }
        if flags:
            item["flags"] = flags
        if hints:
            item["raw_hints"] = hints[:2]
        enriched.append(item)

    (WORK_DIR / "all_ids.json").write_text(
        json.dumps([e["id"] for e in entries_sorted], ensure_ascii=False), encoding="utf-8"
    )

    num_batches = 0
    for i in range(0, len(enriched), BATCH_SIZE):
        chunk = enriched[i : i + BATCH_SIZE]
        p = IN_DIR / f"batch_{num_batches:03d}.json"
        p.write_text(json.dumps(chunk, ensure_ascii=False), encoding="utf-8")
        num_batches += 1

    print(f"TOTAL_ENTRIES={len(enriched)} BATCHES={num_batches} WITH_HINTS={hint_count}")
    for k, v in flag_counts.most_common():
        print(f"  {k}: {v}")


if __name__ == "__main__":
    main()
