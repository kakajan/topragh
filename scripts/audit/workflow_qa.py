#!/usr/bin/env python3
"""Step 2c: Adversarial Lexicography QA workflow.

Re-checks every uncertain entry, every remove/redirect decision, every
deterministic check failure, and the 250-item stratified random audit sample.
Writes consolidated overrides to scripts/audit/work/qa_overrides.json.
"""
import json
from pathlib import Path

ROOT = Path(WORKSPACES[0]) if WORKSPACES else Path(r"d:\Projects\turkmenlik")
WORK = ROOT / "scripts" / "audit" / "work"
QA_IN_DIR = WORK / "qa_in"
QA_OUT_DIR = WORK / "qa_out"
QA_OUT_DIR.mkdir(parents=True, exist_ok=True)
OVERRIDES_PATH = WORK / "qa_overrides.json"

WAVE_SIZE = 8

ITEM_SCHEMA = {
    "type": "object",
    "properties": {
        "id": {"type": "string"},
        "verdict": {"type": "string", "enum": ["approve", "override"]},
        "action": {"type": "string", "enum": ["keep", "fix", "redirect", "remove"]},
        "redirect_to": {"type": "string"},
        "tk": {"type": "string"},
        "en": {"type": "string"},
        "fa": {"type": "string"},
        "senses": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"en": {"type": "string"}, "fa": {"type": "string"}},
                "required": ["en", "fa"],
            },
        },
        "pos": {
            "type": "string",
            "enum": [
                "noun", "verb", "adjective", "adverb", "pronoun", "numeral",
                "postposition", "conjunction", "particle", "interjection",
                "phrase", "multi",
            ],
        },
        "pos_list": {"type": "array", "items": {"type": "string"}},
        "origin": {"type": "string", "enum": ["native", "russian", "international"]},
        "usage": {"type": "string", "enum": ["general", "turkmenistan_standard"]},
        "native_equivalent": {"type": "string"},
        "domain": {"type": "string"},
        "confidence": {"type": "string", "enum": ["high", "uncertain"]},
        "note": {"type": "string"},
        "sample_error": {"type": "boolean"},
    },
    "required": ["id", "verdict", "action", "tk", "en", "fa", "senses", "pos", "origin", "usage", "confidence"],
}

SCHEMA = {
    "type": "object",
    "properties": {"items": {"type": "array", "items": ITEM_SCHEMA}},
    "required": ["items"],
}

QA_PROMPT = """You are an adversarial senior Turkmen lexicography critic auditing reviewed dictionary entries.
For EACH item below, inspect `original`, `reviewed`, `expanded_raw`, and `qa_reasons`.
1. For `action_remove` / `action_redirect`: make sure NO genuine Turkmen word is wrongly deleted or mis-redirected! If it is a real Turkmen word (even dialectal/archaic), override to `action: "fix"` with clean scholarly gloss.
2. For `uncertain` or `dangling_redirect`: resolve accurately using `expanded_raw` and Turkmen linguistics. Fix dangling redirects to the real canonical Turkmen headword or restore as `action: "fix"`.
3. For deterministic failures (`invalid_tk_char`, `latin_in_fa`, `mt_artifact_fa`, `conjugated_fa`, `noun_with_infinitive_fa`, `verb_without_infinitive_fa`, `empty_field`, `invalid_start_letter`): fix strictly so ZERO violations remain.
4. For `random_audit_sample`: scrutinize severely! Set `sample_error: true` and `verdict: "override"` if ANY real semantic, POS, spelling, or Persian naturalness error exists; otherwise `sample_error: false` and `verdict: "approve"`.
5. Keep `tk` strictly within the 30-letter Turkmen alphabet (NO c, v, q, x, (, ), =, ,, /), `fa` strictly in clean Persian with ZERO Latin letters, verbs -> Persian infinitives, nouns/adjectives -> non-verbal Persian.
Return ALL input `id`s via `finish`.
"""


async def run_shard(idx: int) -> dict:
    in_p = QA_IN_DIR / f"qa_{idx:03d}.json"
    out_p = QA_OUT_DIR / f"qa_{idx:03d}.json"
    entries = json.loads(in_p.read_text(encoding="utf-8"))
    expected = {e["id"] for e in entries}
    if out_p.exists():
        try:
            old = json.loads(out_p.read_text(encoding="utf-8"))
            if expected.issubset({x.get("id") for x in old.get("items") or []}):
                return {"idx": idx, "ok": True, "skipped": True}
        except Exception:
            pass
    try:
        res = await agent(
            f"QA Shard {idx:03d} ({len(entries)} items):\n{QA_PROMPT}\n\nITEMS:\n{json.dumps(entries, ensure_ascii=False)}",
            schema=SCHEMA,
            role=f"QA critic {idx:03d}",
            type_name="research",
            model="pro",
        )
        items = (res or {}).get("items") or []
        out_p.write_text(json.dumps({"items": items}, ensure_ascii=False), encoding="utf-8")
        return {"idx": idx, "ok": expected.issubset({x.get("id") for x in items}), "got": len(items), "expected": len(expected)}
    except Exception as exc:
        return {"idx": idx, "ok": False, "error": str(exc)[:200]}


in_files = sorted(QA_IN_DIR.glob("qa_*.json"))
indices = [int(p.stem.split("_")[1]) for p in in_files]
log(f"QA shards: {len(indices)}")

for w in range(0, len(indices), WAVE_SIZE):
    wave = indices[w : w + WAVE_SIZE]
    phase(f"QA Wave {w // WAVE_SIZE + 1}/{(len(indices) + WAVE_SIZE - 1) // WAVE_SIZE}")
    await parallel(wave, run_shard)

overrides = {}
sample_total = 0
sample_errors = 0
for idx in indices:
    p = QA_OUT_DIR / f"qa_{idx:03d}.json"
    if not p.exists():
        continue
    in_map = {e["id"]: e for e in json.loads((QA_IN_DIR / f"qa_{idx:03d}.json").read_text(encoding="utf-8"))}
    for x in json.loads(p.read_text(encoding="utf-8")).get("items") or []:
        eid = x["id"]
        if "random_audit_sample" in (in_map.get(eid, {}).get("qa_reasons") or []):
            sample_total += 1
            if x.get("sample_error"):
                sample_errors += 1
        if x.get("verdict") == "override":
            overrides[eid] = x

OVERRIDES_PATH.write_text(json.dumps(overrides, ensure_ascii=False, indent=2), encoding="utf-8")
rate = (sample_errors / sample_total * 100.0) if sample_total else 0.0
print(json.dumps({"overrides": len(overrides), "sample_total": sample_total, "sample_errors": sample_errors, "sample_error_rate_pct": round(rate, 2)}, indent=2))
