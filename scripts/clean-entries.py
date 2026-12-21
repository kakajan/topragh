#!/usr/bin/env python3
"""Clean data/canonical/entries.json for SEO & linguistic accuracy.

- Backs up entries.json once to entries.backup-20261221.json
- Strips leading/trailing punctuation from headwords (fixes 112 duplicate slugs like perizat-2)
- Fixes OCR '?' -> 'ş' bugs in English & Persian glosses
- Handles reversed English->Turkmen entries (redirects to real Turkmen headword or 410s junk)
- Cleans repeated words and stray '(r)' / '(ر)' markers in Persian glosses
- Writes stats.json, web/deploy/redirects.map, and web/deploy/gone.map
"""
from __future__ import annotations

import json
import re
import shutil
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
CANON = ROOT / "data" / "canonical"
ENTRIES_PATH = CANON / "entries.json"
BACKUP_PATH = CANON / "entries.backup-20261221.json"
STATS_PATH = CANON / "stats.json"
DEPLOY_DIR = ROOT / "web" / "deploy"

TK_DIAC = re.compile(r"[äçňöşüýžÄÇŇÖŞÜÝŽ]")
EN_R = re.compile(r"\(r\)", re.I)
TK_INF = re.compile(r"\b[a-zäçňöşüýž]{3,}(mak|mek|ymak|imek|lanmak|lenmek)\b", re.I)
EN_FUNC = re.compile(r"\b(to|be|of|the|with|from|into|somebody|someone|something|person|means|used)\b", re.I)

KNOWN_410_SLUGS = [
    "/en/w/capita/", "/w/capita/",
    "/w/yello/", "/en/w/yello/",
    "/en/w/yone/", "/w/yone/",
    "/en/w/kapita/", "/w/kapita/",
    "/en/w/natura/", "/w/natura/",
    "/w/specia/", "/en/w/specia/",
    "/w/ated/", "/en/w/ated/",
    "/w/blitzkreig/", "/en/w/blitzkreig/",
]

def strip_tk(tk: str) -> str:
    t = unicodedata.normalize("NFC", tk).strip()
    t = re.sub(r'^[\(\[\"\'\s,;:.!?-]+', "", t)
    t = re.sub(r'[\)\(\[\]\"\'\s,;:.!?]+$', "", t)
    t = re.sub(r"\s+\d+\.$", "", t)
    return re.sub(r"\s+", " ", t).strip()

def slugify(tk: str) -> str:
    s = unicodedata.normalize("NFKC", tk).lower().strip()
    s = re.sub(r"\s+", "-", s)
    s = re.sub(r"[^\w-]", "", s, flags=re.UNICODE).replace("_", "")
    return re.sub(r"-+", "-", s).strip("-")

def fix_q_ocr(text: str) -> str:
    if not text:
        return text
    out = re.sub(r"(?i)\b(where|who|what|which|really|why|how|much|many|number|eating)ş\b", r"\1?", text)
    out = re.sub(r"\(ş\)", "(?)", out)
    out = re.sub(r'(?i)"reallyş"', '"really?"', out)
    return out

def clean_fa(text: str) -> str:
    if not text:
        return text
    t = fix_q_ocr(text).strip()
    t = re.sub(r"\s*\(\s*[rRر]\s*\)", "", t)
    t = re.sub(r"^[I1]+\.\s*", "", t)
    t = re.sub(r"[،,؛;:\.\s]+$", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    # Deduplicate adjacent identical Persian words like "من من" or "چرخش، چرخش"
    parts = re.split(r"(\s*[،؛]\s*|\s+)", t)
    tokens = [p for p in parts if p.strip() and p.strip() not in ("،", "؛")]
    if len(tokens) == 2 and tokens[0] == tokens[1]:
        t = tokens[0]
    return t

def clean_en(text: str) -> str:
    if not text:
        return text
    t = fix_q_ocr(text).strip()
    t = re.sub(r"\s*\([rR]\)", "", t)
    t = re.sub(r"\s*[,;:]\s*$", "", t)
    return re.sub(r"\s+", " ", t).strip()

def is_reversed(e: dict) -> bool:
    tk = e["tk"].strip()
    en = (e.get("en") or "").strip()
    fa = (e.get("fa") or "").strip()
    if TK_DIAC.search(tk):
        return False
    # Never treat genuine Turkmen words/suffixes as reversed English
    if re.search(r"(mak|mek|lyk|lik|luk|lük|dy|di)$", tk.lower()) or tk.lower() in {"otluk", "oturdy", "owarra"}:
        return False
    if EN_R.search(en):
        return True
    if EN_FUNC.search(en):
        return False
    if not re.search(r"[\u0600-\u06FF]", fa) and re.search(r"[a-zäçňöşüýž]", fa.lower()):
        if TK_DIAC.search(en) or TK_INF.search(en):
            return True
        if en.lower() in fa.lower() and not re.search(r"\b(area|grassy|away|far|curled|up|he|she|was|go)\b", en.lower()):
            return True
    if TK_INF.search(en):
        return True
    return False

def merge_senses(base: dict, extra: dict) -> None:
    existing = {(s.get("en", "").lower().strip(), s.get("fa", "").lower().strip()) for s in base.get("senses", [])}
    for s in extra.get("senses", []):
        se = clean_en(s.get("en", ""))
        sf = clean_fa(s.get("fa", ""))
        if not se:
            continue
        key = (se.lower(), sf.lower())
        if key not in existing:
            base.setdefault("senses", []).append({"en": se, "fa": sf})
            existing.add(key)
    tags = set(base.get("tags") or []) | set(extra.get("tags") or [])
    base["tags"] = sorted(tags)
    if base.get("fa_status") != "reviewed" and extra.get("fa_status") == "reviewed":
        base["fa_status"] = "reviewed"
    if not base.get("fa") and extra.get("fa"):
        base["fa"] = clean_fa(extra["fa"])

def main() -> None:
    if not BACKUP_PATH.exists():
        shutil.copy2(ENTRIES_PATH, BACKUP_PATH)
    raw = json.loads(BACKUP_PATH.read_text(encoding="utf-8"))
    print(f"Loaded {len(raw)} entries from backup")

    # Pass 1: clean headwords, glosses, OCR bugs; identify reversed entries
    cleaned_map: dict[str, dict] = {}
    redirects: dict[str, str] = {}
    gone_uris: set[str] = set(KNOWN_410_SLUGS)
    reversed_list: list[dict] = []

    junk_ids = {"ated", "blitzkreig", "capita", "yello", "yone", "kapita", "natura", "specia"}
    merged_dups = 0
    ocr_fixed = 0

    for e in raw:
        old_id = e["id"]
        if old_id in junk_ids:
            gone_uris.add(f"/w/{old_id}/")
            gone_uris.add(f"/en/w/{old_id}/")
            continue

        orig_en = e.get("en", "")
        orig_fa = e.get("fa", "")
        new_tk = strip_tk(e["tk"])
        if not new_tk:
            gone_uris.add(f"/w/{old_id}/")
            gone_uris.add(f"/en/w/{old_id}/")
            continue

        new_en = clean_en(orig_en)
        new_fa = clean_fa(orig_fa)
        if fix_q_ocr(orig_en) != orig_en or fix_q_ocr(orig_fa) != orig_fa:
            ocr_fixed += 1

        new_senses = []
        seen_s = set()
        for s in e.get("senses") or []:
            se = clean_en(s.get("en", ""))
            sf = clean_fa(s.get("fa", ""))
            if not se and not sf:
                continue
            k = (se.lower(), sf.lower())
            if k not in seen_s:
                new_senses.append({"en": se, "fa": sf})
                seen_s.add(k)
        if not new_senses and (new_en or new_fa):
            new_senses = [{"en": new_en, "fa": new_fa}]

        item = {
            "id": slugify(new_tk) or old_id,
            "tk": new_tk,
            "letter": new_tk[0].lower(),
            "en": new_en,
            "fa": new_fa,
            "fa_status": e.get("fa_status", "mt_draft"),
            "senses": new_senses,
            "tags": sorted(set(e.get("tags") or [])),
        }

        if is_reversed(e):
            item["_old_id"] = old_id
            reversed_list.append(item)
            continue

        sid = item["id"]
        if sid in cleaned_map:
            merge_senses(cleaned_map[sid], item)
            merged_dups += 1
            if old_id != sid:
                redirects[f"/w/{old_id}/"] = f"/w/{sid}/"
                redirects[f"/en/w/{old_id}/"] = f"/en/w/{sid}/"
        else:
            cleaned_map[sid] = item
            if old_id != sid:
                redirects[f"/w/{old_id}/"] = f"/w/{sid}/"
                redirects[f"/en/w/{old_id}/"] = f"/en/w/{sid}/"

    # Pass 2: resolve reversed English->Turkmen entries
    rev_redirected = 0
    rev_gone = 0
    tk_lookup = {v["tk"].lower(): k for k, v in cleaned_map.items()}
    for item in reversed_list:
        old_id = item["_old_id"]
        first_tk = re.split(r"[,;]", item["en"])[0].strip().lower()
        target_id = tk_lookup.get(first_tk) or (slugify(first_tk) if slugify(first_tk) in cleaned_map else None)
        if target_id and target_id != old_id:
            redirects[f"/w/{old_id}/"] = f"/w/{target_id}/"
            redirects[f"/en/w/{old_id}/"] = f"/en/w/{target_id}/"
            rev_redirected += 1
        else:
            gone_uris.add(f"/w/{old_id}/")
            gone_uris.add(f"/en/w/{old_id}/")
            rev_gone += 1

    # Remove self-redirects or redirects to missing targets
    final_redirects: dict[str, str] = {}
    for src, dst in redirects.items():
        if src == dst:
            continue
        dst_slug = dst.rstrip("/").split("/")[-1]
        if dst_slug in cleaned_map:
            final_redirects[src] = dst

    # Ensure gone_uris never conflict with live entries or redirects
    final_gone = sorted(
        u for u in gone_uris
        if u not in final_redirects and u.rstrip("/").split("/")[-1] not in cleaned_map
    )

    entries = sorted(cleaned_map.values(), key=lambda x: (x["letter"], x["tk"].lower(), x["id"]))
    letter_counts = dict(sorted(Counter(e["letter"] for e in entries).items()))
    loanword_count = sum(1 for e in entries if "russian_loanword" in (e.get("tags") or []))
    multi_sense_count = sum(1 for e in entries if len(e.get("senses") or []) >= 2)
    # Count rich/indexable EN entries
    en_indexable = sum(
        1 for e in entries
        if len(e.get("senses") or []) >= 2 or len((e.get("en") or "").split()) >= 3
    )

    ENTRIES_PATH.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    stats = {
        "totalEntries": len(entries),
        "lettersCount": len(letter_counts),
        "letterCounts": letter_counts,
        "loanwordCount": loanword_count,
        "multiSenseCount": multi_sense_count,
        "enIndexableCount": en_indexable,
        "mergedDuplicates": merged_dups,
        "reversedRedirected": rev_redirected,
        "reversedGone": rev_gone,
        "ocrFixed": ocr_fixed,
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
    }
    STATS_PATH.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Write Nginx maps (UTF-8 decoded $uri matching)
    DEPLOY_DIR.mkdir(parents=True, exist_ok=True)
    redir_lines = [
        "# Auto-generated by scripts/clean-entries.py — include inside http {} context",
        "map $uri $topragh_redirect {",
        "    default \"\";",
    ]
    for src, dst in sorted(final_redirects.items()):
        encoded_dst = quote(dst, safe="/:")
        escaped_src = src.replace('"', '\\"')
        redir_lines.append(f'    "{escaped_src}" "https://topragh.ir{encoded_dst}";')
    redir_lines.append("}")
    (DEPLOY_DIR / "redirects.map").write_text("\n".join(redir_lines) + "\n", encoding="utf-8")

    gone_lines = [
        "# Auto-generated by scripts/clean-entries.py — include inside http {} context",
        "map $uri $topragh_gone {",
        "    default 0;",
    ]
    for u in final_gone:
        escaped_u = u.replace('"', '\\"')
        gone_lines.append(f'    "{escaped_u}" 1;')
    gone_lines.append("}")
    (DEPLOY_DIR / "gone.map").write_text("\n".join(gone_lines) + "\n", encoding="utf-8")

    print(json.dumps(stats, ensure_ascii=False, indent=2))
    print(f"redirects={len(final_redirects)} gone={len(final_gone)}")

if __name__ == "__main__":
    main()
