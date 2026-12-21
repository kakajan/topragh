#!/usr/bin/env python3
"""Deep linguistic & SEO curation for Topragh entries.json.

- Preserves existing redirects.map and gone.map rules (no regression!).
- Removes verified reversed English->Turkmen entries and 301-redirects to real Turkmen headwords.
- Resolves redirect chains (A->B->C => A->C) and avoids self-redirects or dangling targets.
- Cleans raw abbreviations (r., I., II., bot., zool., adj., [a:], [u:], [y:], trailing 2.) from en/fa.
- Preserves 'russian_loanword' tag when stripping 'r.'.
- Removes MT repetitions and stray Latin artifacts from fa.
- Applies curated scholar-grade glosses (fa_status='reviewed') for POPULAR_IDS, latin_fa fixes & 500+ core words.
- Writes entries.json, stats.json, web/deploy/redirects.map, and web/deploy/gone.map.
"""
from __future__ import annotations

import json, re, sys, unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, unquote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from mirrors_part1 import MIRROR_REDIRECTS_1
from mirrors_part2 import MIRROR_REDIRECTS_2
from mirrors_part3 import MIRROR_REDIRECTS_3, EXTRA_GONE_IDS
from curated_fixes_a import CURATED_A
from curated_fixes_b import CURATED_B
from core_1 import CORE_1
from core_2 import CORE_2
from core_3 import CORE_3
from core_4 import CORE_4
from core_5 import CORE_5

CANON = ROOT / "data" / "canonical"
ENTRIES_PATH = CANON / "entries.json"
STATS_PATH = CANON / "stats.json"
DEPLOY_DIR = ROOT / "web" / "deploy"

ALL_SWAPPED = {}
ALL_SWAPPED.update(MIRROR_REDIRECTS_1)
ALL_SWAPPED.update(MIRROR_REDIRECTS_2)
ALL_SWAPPED.update(MIRROR_REDIRECTS_3)

ALL_CURATED = {}
for d in (CORE_1, CORE_2, CORE_3, CORE_4, CORE_5, CURATED_A, CURATED_B):
    ALL_CURATED.update(d)

ABBR_PREFIX_RE = re.compile(
    r"^(?:[IVX]+\.\s*|\d+\.\s*|r[.,]\s*|n\.\s*|v\.\s*|adj\.\s*|adv\.\s*|fig\.\s*|bot\.\s*|zool\.\s*|anat\.\s*|med\.\s*|geog\.\s*|colloq\.\s*|obs\.\s*|lit\.\s*|andj\.\s*)+",
    re.I,
)
PHON_RE = re.compile(r"\[[a-zäöüýçşňžáéíóú:,\s-]{1,12}\]\s*", re.I)
R_MARKER_RE = re.compile(r"(?:^|[\s;(,])r[.,](?:\s|$)", re.I)

def parse_existing_redirects(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.exists():
        return out
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r'^\s*"([^"]+)"\s+"https://topragh\.ir([^"]+)";\s*$', line)
        if m:
            out[unquote(m.group(1))] = unquote(m.group(2))
    return out

def parse_existing_gone(path: Path) -> set[str]:
    out: set[str] = set()
    if not path.exists():
        return out
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r'^\s*"([^"]+)"\s+1;\s*$', line)
        if m:
            out.add(unquote(m.group(1)))
    return out

def clean_en_text(text: str) -> tuple[str, bool]:
    if not text:
        return "", False
    is_russian = bool(R_MARKER_RE.search(text))
    t = unicodedata.normalize("NFC", text).strip()
    t = PHON_RE.sub("", t)
    t = re.sub(r"\(\s*r\s*\)", "", t, flags=re.I)
    t = re.sub(r"\b(?:I|II|III)\.\s*", " ", t)
    t = re.sub(r"(^|[\s;])r[.,]\s+", r"\1", t, flags=re.I)
    t = re.sub(r"\b(?:bot|zool|anat|med|geog|fig|colloq|obs|lit|andj|adj|adv|n|v)\.\s*", "", t, flags=re.I)
    t = re.sub(r"\s+\d+\.\s*$", "", t)
    t = re.sub(r"^\d+\.\s*", "", t)
    if re.search(r"\b2\.\s", t):
        t = "1. " + t
    t = re.sub(r"\s+[,;:.]+\s*$", "", t)
    t = re.sub(r"\s+([,;:])", r"\1", t)
    t = re.sub(r"[,;]{2,}", ";", t)
    t = re.sub(r"\(\s*$", "", t)
    t = re.sub(r"\s+", " ", t).strip(" ,;:")
    return t, is_russian

def dedup_fa_parts(text: str) -> str:
    if not text:
        return ""
    t = unicodedata.normalize("NFC", text).strip()
    t = PHON_RE.sub("", t)
    t = re.sub(r"\b(?:II|III|I)\.\s*", "", t)
    t = re.sub(r"(?:^|\s)I(?=\s+\d|\s*$)", "", t)
    t = re.sub(r"(?:^|[،؛\s])r[،,]\s*", " ", t, flags=re.I)
    t = re.sub(r"\b(?:bot|zool|adv|geog|adj)\b\.?\s*", "", t, flags=re.I)
    t = re.sub(r"^ربات\s+", "", t)
    t = re.sub(r"[؛،,]\s*انجیر\s*$", "", t)
    t = re.sub(r"\s*\(\s*بازگشت\s*\)", "", t)
    t = re.sub(r"\s*\d+\s*$", "", t)
    t = re.sub(r"^[؛،,:\s]+|[؛،,:\s]+$", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    # Deduplicate comma/semicolon clauses preserving order
    clauses = re.split(r"\s*([؛،,;])\s*", t)
    seen = set()
    kept = []
    i = 0
    while i < len(clauses):
        val = clauses[i].strip()
        sep = clauses[i + 1] if i + 1 < len(clauses) else ""
        norm = re.sub(r"[\s\u200c]+", "", val)
        if val and norm not in seen:
            seen.add(norm)
            kept.append(val)
        i += 2
    t = "، ".join(kept) if kept else t
    # Collapse consecutive identical tokens (e.g. "برگشت برگشت")
    t = re.sub(r"(\b\S{2,}\b)(?:\s+\1\b)+", r"\1", t)
    return t.strip(" ،؛,;")

def main() -> None:
    entries = json.loads(ENTRIES_PATH.read_text(encoding="utf-8"))
    orig_count = len(entries)
    existing_redirects = parse_existing_redirects(DEPLOY_DIR / "redirects.map")
    existing_gone = parse_existing_gone(DEPLOY_DIR / "gone.map")

    by_id = {e["id"]: e for e in entries}
    new_redirects = dict(existing_redirects)
    new_gone = set(existing_gone)
    removed_swapped = 0
    removed_gone = 0
    en_cleaned = 0
    fa_cleaned = 0
    curated_applied = 0

    kept: list[dict] = []
    for e in entries:
        eid = e["id"]
        if eid in ALL_SWAPPED:
            dst = ALL_SWAPPED[eid]
            if dst in by_id and dst != eid:
                new_redirects[f"/w/{eid}/"] = f"/w/{dst}/"
                new_redirects[f"/en/w/{eid}/"] = f"/en/w/{dst}/"
                removed_swapped += 1
                continue
            elif dst == eid:
                pass
            else:
                new_gone.add(f"/w/{eid}/")
                new_gone.add(f"/en/w/{eid}/")
                removed_gone += 1
                continue
        if eid in EXTRA_GONE_IDS:
            new_gone.add(f"/w/{eid}/")
            new_gone.add(f"/en/w/{eid}/")
            removed_gone += 1
            continue

        tags = set(e.get("tags") or [])
        orig_en = e.get("en") or ""
        orig_fa = e.get("fa") or ""
        c_en, is_r = clean_en_text(orig_en)
        if is_r:
            tags.add("russian_loanword")
        c_fa = dedup_fa_parts(orig_fa)
        if c_en != orig_en:
            en_cleaned += 1
        if c_fa != orig_fa:
            fa_cleaned += 1

        senses = []
        seen_s = set()
        for s in e.get("senses") or []:
            se, sr = clean_en_text(s.get("en") or "")
            if sr:
                tags.add("russian_loanword")
            sf = dedup_fa_parts(s.get("fa") or "")
            if not se and not sf:
                continue
            k = (se.lower(), sf)
            if k not in seen_s:
                senses.append({"en": se, "fa": sf})
                seen_s.add(k)

        if eid in ALL_CURATED:
            cur_en, cur_fa = ALL_CURATED[eid]
            c_en, c_fa = cur_en, cur_fa
            e["fa_status"] = "reviewed"
            curated_applied += 1
            # Keep senses in sync for curated single/multi entries
            en_parts = [p.strip() for p in re.split(r"\s+\d+\.\s*", re.sub(r"^1\.\s*", "", cur_en)) if p.strip()]
            fa_parts = [p.strip() for p in re.split(r"[؛;]\s*[۱۲۳۴۵۶]\.\s*|\s+\d+\.\s*", re.sub(r"^[۱۲۳۴۵۶1]\.\s*", "", cur_fa)) if p.strip()]
            if len(en_parts) == len(fa_parts) and len(en_parts) >= 1:
                senses = [{"en": ep, "fa": fp} for ep, fp in zip(en_parts, fa_parts)]
            else:
                senses = [{"en": cur_en, "fa": cur_fa}]

        if not senses and (c_en or c_fa):
            senses = [{"en": c_en, "fa": c_fa}]

        e["en"] = c_en
        e["fa"] = c_fa
        e["senses"] = senses
        e["tags"] = sorted(tags)
        # Clean stray punctuation/uppercase in headword display only if single char glitches
        if e["tk"].startswith("-") or e["tk"].endswith("°"):
            e["tk"] = e["tk"].strip("-° ")
        kept.append(e)

    # Resolve redirect chains & prune dangling/self redirects
    live_ids = {e["id"] for e in kept}
    def resolve(u: str) -> str:
        seen = set()
        cur = u
        while cur in new_redirects and cur not in seen:
            seen.add(cur)
            cur = new_redirects[cur]
        return cur

    final_redirects: dict[str, str] = {}
    for src in sorted(new_redirects):
        dst = resolve(new_redirects[src])
        src_slug = src.rstrip("/").split("/")[-1]
        dst_slug = dst.rstrip("/").split("/")[-1]
        if src == dst or src_slug in live_ids:
            continue
        if dst_slug in live_ids:
            final_redirects[src] = dst
        else:
            new_gone.add(src)

    final_gone = sorted(
        u for u in new_gone
        if u not in final_redirects and u.rstrip("/").split("/")[-1] not in live_ids
    )

    kept.sort(key=lambda x: (x["letter"], x["tk"].lower(), x["id"]))
    letter_counts = dict(sorted(Counter(e["letter"] for e in kept).items()))
    loanword_count = sum(1 for e in kept if "russian_loanword" in (e.get("tags") or []))
    multi_sense_count = sum(1 for e in kept if len(e.get("senses") or []) >= 2)
    reviewed_count = sum(1 for e in kept if e.get("fa_status") == "reviewed")
    en_indexable = sum(
        1 for e in kept
        if len(e.get("senses") or []) >= 2 or len((e.get("en") or "").split()) >= 3
    )

    ENTRIES_PATH.write_text(json.dumps(kept, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    stats = {
        "totalEntries": len(kept),
        "lettersCount": len(letter_counts),
        "letterCounts": letter_counts,
        "loanwordCount": loanword_count,
        "multiSenseCount": multi_sense_count,
        "reviewedCount": reviewed_count,
        "enIndexableCount": en_indexable,
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
    }
    STATS_PATH.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Write Nginx maps
    redir_lines = [
        "# Auto-generated by scripts/curation/apply_curation.py — include inside http {} context",
        "map $uri $topragh_redirect {",
        '    default "";',
    ]
    for src, dst in sorted(final_redirects.items()):
        redir_lines.append(f'    "{src.replace(chr(34), chr(92)+chr(34))}" "https://topragh.ir{quote(dst, safe="/:")}";')
    redir_lines.append("}")
    (DEPLOY_DIR / "redirects.map").write_text("\n".join(redir_lines) + "\n", encoding="utf-8")

    gone_lines = [
        "# Auto-generated by scripts/curation/apply_curation.py — include inside http {} context",
        "map $uri $topragh_gone {",
        "    default 0;",
    ]
    for u in final_gone:
        gone_lines.append(f'    "{u.replace(chr(34), chr(92)+chr(34))}" 1;')
    gone_lines.append("}")
    (DEPLOY_DIR / "gone.map").write_text("\n".join(gone_lines) + "\n", encoding="utf-8")

    # Keep combined topragh-redirects.conf in sync!
    (DEPLOY_DIR / "topragh-redirects.conf").write_text(
        "\n".join(redir_lines) + "\n\n" + "\n".join(gone_lines) + "\n", encoding="utf-8"
    )

    print(json.dumps({
        "orig": orig_count, "kept": len(kept),
        "removed_swapped": removed_swapped, "removed_gone": removed_gone,
        "en_cleaned": en_cleaned, "fa_cleaned": fa_cleaned,
        "curated_applied": curated_applied, "reviewed_total": reviewed_count,
        "redirects": len(final_redirects), "gone": len(final_gone),
    }, indent=2, ensure_ascii=False))

if __name__ == "__main__":
    main()
