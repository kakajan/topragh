#!/usr/bin/env python3
"""Step 3: Compile audited lexicon + QA overrides into canonical data & Nginx maps.

Merges scripts/audit/work/out/batch_*.json + qa_overrides.json, handles renames,
collisions, redirects, 410 gone rules (preserving all existing rules without chains
or loops), writes entries.json, stats.json, redirects.map, gone.map, and
topragh-redirects.conf, then runs strict scholarly validation assertions.
"""
from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote, unquote

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "scripts" / "audit" / "work"
IN_DIR = WORK / "in"
OUT_DIR = WORK / "out"
OVERRIDES_PATH = WORK / "qa_overrides.json"
CANON = ROOT / "data" / "canonical"
ENTRIES_PATH = CANON / "entries.json"
STATS_PATH = CANON / "stats.json"
DEPLOY_DIR = ROOT / "web" / "deploy"

VALID_START = set("abçdeäfghijžklmnoöprsştuüwyýz")
INVALID_TK_RE = re.compile(r"[cvqxCVQX()=,/\[\]]")
LATIN_RE = re.compile(r"[A-Za-z]")
MT_BAD_FA = ("گرم مورد", "گرم شی", "آنات", "مدت)", "آشپزی)", "ربات ")
POPULAR_IDS = {
    "jem", "sessiz", "gury", "meslik", "mele", "bes", "tüm", "ata",
    "dert", "jahan", "ses", "kert", "nal", "ýaýratmak", "sersag",
    "ýadadýan", "delil", "ýanynda", "parta", "sapak", "ýeňlemek",
    "salam", "sag-bol", "suw", "çörek", "öý", "kitap", "mekdep", "watan",
    "ene", "gün", "aý", "ýyldyz", "toprak", "dost", "söýgi", "bagt",
}


def nfc(s: str) -> str:
    return unicodedata.normalize("NFC", (s or "").strip())


def slugify(tk: str) -> str:
    s = nfc(tk).lower()
    s = re.sub(r"[^\w\s-]", "", s, flags=re.U)
    s = re.sub(r"[\s_]+", "-", s)
    s = re.sub(r"-+", "-", s).strip("-")
    return s


def parse_existing_redirects(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    if not path.exists():
        return out
    for ln in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r'^\s*"([^"]+)"\s+"https://topragh\.ir([^"]+)";\s*$', ln)
        if m:
            out[unquote(m.group(1))] = unquote(m.group(2))
    return out


def parse_existing_gone(path: Path) -> set[str]:
    out: set[str] = set()
    if not path.exists():
        return out
    for ln in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r'^\s*"([^"]+)"\s+1;\s*$', ln)
        if m:
            out.add(unquote(m.group(1)))
    return out


def enc_path(p: str) -> str:
    # Percent-encode non-ASCII chars matching RFC 3986 / Nginx $uri encoding
    parts = p.split("/")
    return "/".join(quote(seg, safe="") for seg in parts)


def merge_senses(base: list[dict], extra: list[dict]) -> list[dict]:
    out = list(base)
    seen = {(s["en"].lower().strip(), (s.get("fa") or "").strip()) for s in base}
    for s in extra:
        se = nfc(s.get("en") or "")
        sf = nfc(s.get("fa") or "")
        k = (se.lower(), sf)
        if (se or sf) and k not in seen:
            out.append({"en": se, "fa": sf})
            seen.add(k)
    return out


def is_en_indexable(e: dict) -> bool:
    if e["id"] in POPULAR_IDS:
        return True
    if len(e.get("senses") or []) >= 2:
        return True
    return len((e.get("en") or "").split()) >= 3


def main() -> None:
    orig_entries = json.loads(ENTRIES_PATH.read_text(encoding="utf-8"))
    orig_by_id = {e["id"]: e for e in orig_entries}

    reviewed: dict[str, dict] = {}
    for p in sorted(OUT_DIR.glob("batch_*.json")):
        for x in json.loads(p.read_text(encoding="utf-8")).get("items") or []:
            reviewed[x["id"]] = x

    if OVERRIDES_PATH.exists():
        overrides = json.loads(OVERRIDES_PATH.read_text(encoding="utf-8"))
        for eid, ov in overrides.items():
            reviewed[eid] = ov

    redirects = parse_existing_redirects(DEPLOY_DIR / "redirects.map")
    gone = parse_existing_gone(DEPLOY_DIR / "gone.map")

    # Separate live entries, redirects, and removals
    by_new_id: dict[str, dict] = {}
    pending_redirects: dict[str, str] = {}
    removed_ids: set[str] = set()

    for orig_e in orig_entries:
        oid = orig_e["id"]
        r = reviewed.get(oid)
        if not r:
            raise RuntimeError(f"Missing review record for id={oid!r}")
        act = r["action"]
        if act == "remove":
            removed_ids.add(oid)
            gone.add(f"/w/{oid}/")
            gone.add(f"/en/w/{oid}/")
            continue
        if act == "redirect":
            dst_slug = slugify(r.get("redirect_to") or "")
            if dst_slug and dst_slug != oid:
                pending_redirects[oid] = dst_slug
            else:
                removed_ids.add(oid)
                gone.add(f"/w/{oid}/")
                gone.add(f"/en/w/{oid}/")
            continue

        tk = nfc(r["tk"])
        en = nfc(r["en"])
        fa = nfc(r["fa"])
        new_id = slugify(tk)
        if not new_id:
            removed_ids.add(oid)
            gone.add(f"/w/{oid}/")
            gone.add(f"/en/w/{oid}/")
            continue

        senses = []
        for s in r.get("senses") or []:
            se, sf = nfc(s.get("en") or ""), nfc(s.get("fa") or "")
            if se or sf:
                senses.append({"en": se, "fa": sf})
        if not senses:
            senses = [{"en": en, "fa": fa}]

        origin = r.get("origin") or "native"
        usage = r.get("usage") or "general"
        tags = set(orig_e.get("tags") or [])
        # Keep POS tags clean and sync russian_loanword tag with origin
        tags -= {"noun", "verb", "adjective", "adverb"}
        if origin in ("russian", "international"):
            tags.add("russian_loanword")
        else:
            tags.discard("russian_loanword")
        pos = r.get("pos") or "noun"
        if pos in ("noun", "verb", "adjective", "adverb"):
            tags.add(pos)

        entry: dict = {
            "id": new_id,
            "tk": tk,
            "letter": tk.lower()[0],
            "en": en,
            "fa": fa,
            "fa_status": "reviewed" if r.get("confidence") == "high" else "mt_draft",
            "senses": senses,
            "tags": sorted(tags),
            "pos": pos,
            "origin": origin,
            "usage": usage,
        }
        if pos == "multi" and r.get("pos_list"):
            entry["pos_list"] = list(dict.fromkeys(r["pos_list"]))
        dom = (r.get("domain") or "").strip().lower()
        if dom:
            entry["domain"] = dom
        neq = (r.get("native_equivalent") or "").strip()
        if neq:
            entry["native_equivalent"] = slugify(neq)

        if new_id in by_new_id:
            # Merge collision carefully — prefer longer/richer curated gloss
            cur = by_new_id[new_id]
            cur["senses"] = merge_senses(cur["senses"], entry["senses"])
            if len(cur["senses"]) > 1:
                cur["en"] = " ".join(f"{i+1}. {s['en']}" for i, s in enumerate(cur["senses"]))
                cur["fa"] = "؛ ".join(f"{s['fa']}" for s in cur["senses"])
            cur["tags"] = sorted(set(cur["tags"]) | set(entry["tags"]))
            if not cur.get("native_equivalent") and entry.get("native_equivalent"):
                cur["native_equivalent"] = entry["native_equivalent"]
            if not cur.get("domain") and entry.get("domain"):
                cur["domain"] = entry["domain"]
            if entry["fa_status"] == "reviewed":
                cur["fa_status"] = "reviewed"
        else:
            by_new_id[new_id] = entry

        if oid != new_id:
            pending_redirects[oid] = new_id

    # Validate native_equivalent pointers so none 404
    neq_valid = 0
    for e in by_new_id.values():
        neq = e.get("native_equivalent")
        if neq:
            if neq in by_new_id and neq != e["id"]:
                neq_valid += 1
            elif neq in pending_redirects and pending_redirects[neq] in by_new_id and pending_redirects[neq] != e["id"]:
                e["native_equivalent"] = pending_redirects[neq]
                neq_valid += 1
            else:
                e.pop("native_equivalent", None)

    # Register pending redirects into redirects map
    for src_id, dst_id in pending_redirects.items():
        if src_id in by_new_id:
            continue
        redirects[f"/w/{src_id}/"] = f"/w/{dst_id}/"
        redirects[f"/en/w/{src_id}/"] = f"/en/w/{dst_id}/"

    # Resolve chains & remove live-source redirects, self-redirects, and dangling targets
    live_paths = {f"/w/{eid}/" for eid in by_new_id} | {f"/en/w/{eid}/" for eid in by_new_id}
    final_redirects: dict[str, str] = {}
    for src, dst in redirects.items():
        if src in live_paths:
            continue
        cur = dst
        seen = {src}
        while cur in redirects and cur not in seen:
            seen.add(cur)
            cur = redirects[cur]
        if cur == src or cur in seen - {src}:
            continue
        if cur in live_paths:
            final_redirects[src] = cur
        else:
            gone.add(src)

    # Never mark a live page or redirected source as 410 gone
    final_gone = sorted(p for p in gone if p not in live_paths and p not in final_redirects)

    # Sort canonical entries deterministically
    final_entries = sorted(by_new_id.values(), key=lambda e: (e["letter"], e["tk"].lower(), e["id"]))

    # Write entries.json & stats.json
    ENTRIES_PATH.write_text(json.dumps(final_entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    letter_counts = dict(sorted(Counter(e["letter"] for e in final_entries).items()))
    stats = {
        "totalEntries": len(final_entries),
        "lettersCount": len(letter_counts),
        "letterCounts": letter_counts,
        "loanwordCount": sum(1 for e in final_entries if "russian_loanword" in e["tags"]),
        "multiSenseCount": sum(1 for e in final_entries if len(e["senses"]) >= 2),
        "reviewedCount": sum(1 for e in final_entries if e["fa_status"] == "reviewed"),
        "nativeEquivalentCount": neq_valid,
        "enIndexableCount": sum(1 for e in final_entries if is_en_indexable(e)),
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
    }
    STATS_PATH.write_text(json.dumps(stats, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Write Nginx maps
    header_r = [
        "# Auto-generated by scripts/audit/step3_compile_and_validate.py — include inside http {} context",
        "map $uri $topragh_redirect {",
        '    default "";',
    ]
    r_lines = [f'    "{enc_path(s)}" "https://topragh.ir{enc_path(d)}";' for s, d in sorted(final_redirects.items())]
    header_g = [
        "# Auto-generated by scripts/audit/step3_compile_and_validate.py — include inside http {} context",
        "map $uri $topragh_gone {",
        "    default 0;",
    ]
    g_lines = [f'    "{enc_path(p)}" 1;' for p in final_gone]

    (DEPLOY_DIR / "redirects.map").write_text("\n".join(header_r + r_lines + ["}"]) + "\n", encoding="utf-8")
    (DEPLOY_DIR / "gone.map").write_text("\n".join(header_g + g_lines + ["}"]) + "\n", encoding="utf-8")
    (DEPLOY_DIR / "topragh-redirects.conf").write_text(
        "\n".join(header_r + r_lines + ["}", ""] + header_g + g_lines + ["}"]) + "\n", encoding="utf-8"
    )

    # === STRICT VALIDATION ASSERTIONS ===
    errors: list[str] = []
    if len(letter_counts) != 29:
        errors.append(f"Expected 29 starting letters, got {len(letter_counts)}: {sorted(letter_counts)}")
    for bad_l in ("c", "v", "q", "x", "ň"):
        if bad_l in letter_counts:
            errors.append(f"Forbidden starting letter present: {bad_l} ({letter_counts[bad_l]})")

    ids_seen = set()
    for e in final_entries:
        eid, tk, en, fa = e["id"], e["tk"], e["en"], e["fa"]
        if eid in ids_seen:
            errors.append(f"Duplicate id: {eid}")
        ids_seen.add(eid)
        if INVALID_TK_RE.search(tk):
            errors.append(f"Invalid char in tk ({eid}): {tk!r}")
        if not en or not fa or not e["senses"]:
            errors.append(f"Empty field in {eid}")
        if LATIN_RE.search(fa):
            errors.append(f"Latin char in fa ({eid}): {fa!r}")
        for art in MT_BAD_FA:
            if art == "آشپزی)":
                if re.search(r"^(?:.*,\s*)?آشپزی\)$", fa.strip()):
                    errors.append(f"MT artifact {art!r} in fa ({eid}): {fa!r}")
            elif art in fa:
                errors.append(f"MT artifact {art!r} in fa ({eid}): {fa!r}")
    for s, d in final_redirects.items():
        if s in final_redirects.values():
            errors.append(f"Redirect chain at {s} -> {d}")
        if s == d:
            errors.append(f"Self-redirect at {s}")
        if d not in live_paths:
            errors.append(f"Dangling redirect {s} -> {d}")

    print("STATS:", json.dumps(stats, ensure_ascii=False, indent=2))
    print(f"REDIRECTS={len(final_redirects)} GONE={len(final_gone)} REMOVED={len(removed_ids)}")
    if errors:
        print(f"VALIDATION_ERRORS ({len(errors)}):")
        for err in errors[:40]:
            print("  -", err)
        raise SystemExit(1)
    print("VALIDATION_PASSED: 0 errors")


if __name__ == "__main__":
    main()
