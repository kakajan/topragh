#!/usr/bin/env python3
"""Step 2: Full-corpus scholarly Turkmen lexicon review workflow.

Runs idempotent, checkpointed waves of 10 concurrent research agents (model="pro")
over all scripts/audit/work/in/batch_*.json files and writes validated results
atomically to scripts/audit/work/out/batch_*.json.
"""
import json
from pathlib import Path

ROOT = Path(WORKSPACES[0]) if WORKSPACES else Path(r"d:\Projects\turkmenlik")
IN_DIR = ROOT / "scripts" / "audit" / "work" / "in"
OUT_DIR = ROOT / "scripts" / "audit" / "work" / "out"
OUT_DIR.mkdir(parents=True, exist_ok=True)

WAVE_SIZE = 10

ITEM_SCHEMA = {
    "type": "object",
    "properties": {
        "id": {"type": "string"},
        "action": {"type": "string", "enum": ["keep", "fix", "redirect", "remove"]},
        "redirect_to": {"type": "string"},
        "tk": {"type": "string"},
        "en": {"type": "string"},
        "fa": {"type": "string"},
        "senses": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "en": {"type": "string"},
                    "fa": {"type": "string"},
                },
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
    },
    "required": [
        "id", "action", "tk", "en", "fa", "senses",
        "pos", "origin", "usage", "confidence",
    ],
}

BATCH_SCHEMA = {
    "type": "object",
    "properties": {
        "items": {"type": "array", "items": ITEM_SCHEMA},
    },
    "required": ["items"],
}

SYSTEM_RULES = """You are a senior Turkmen lexicographer (fluent in Turkmenistan literary Turkmen, Iranian/Turkmen-Sahra Turkmen, Persian, English, and Russian loanword etymology).
Review EVERY input entry below with scholarly rigor and return EXACTLY ONE result object per input `id` via the `finish` tool.

RULES:
1. Do NOT call any file tools unless you truly need extra context; all entries (plus `raw_hints` from the Peace Corps Turkmen-English dictionary when flagged) are inline below.
2. Alphabet & headword (`tk`):
   - Valid 30-letter Turkmen Latin alphabet ONLY (NFC lowercase except proper nouns): a, b, ç, d, e, ä, f, g, h, i, j, ž, k, l, m, n, ň, o, ö, p, r, s, ş, t, u, ü, w, y, ý, z.
   - NO c, v, q, x (fix OCR typos: cykdajy->çykdajy, gaýcy->gaýçy, davaý->dawaý, mikroscop->mikroskop, otctawka->otstawka).
   - Strip leaked POS prefixes (`v arryklamak`->`arryklamak`), `(r`/`(r)` markers (`artilleriýa(r`->`artilleriýa`, `familiýa(r`->`familiýa`), `=`, and homonym digits (`diýmek1`->`diýmek`, `öň 1`->`öň`).
   - Comma clumps (`abadançylyk, eşret`, `dialekt(r), şiwe`, `assistent(r), kömekçi`): if a clean canonical word exists, use `action: "redirect"` with `redirect_to` set to that clean id; if it is a true fixed Turkmen paired expression (e.g. `ata-ene`, `agdar-düňder`, `gije-gündiz`), replace comma with hyphen `-`; otherwise keep only the cleanest primary Turkmen headword and clean `tk`.
   - Reversed English headwords (e.g., `cannon -> top`, `calmly -> ine-gana`, `bravery -> pet`, `cheri -> jana-jan`, `cocoon -> pile`): set `action: "redirect"` and `redirect_to` to the real Turkmen word id (slugified lowercase with hyphens for spaces, e.g. `top`, `ine-gana`). Only use `action: "remove"` for pure unrecoverable garbage/clipped sentence fragments with no real lexical entry.
3. Scientific gloss accuracy (`en`, `fa`, `senses`):
   - Expand abbreviations (`gram.`, `anat.`, `bot.`, `zool.`, `med.`, `fig.`, `lit.`) into clean prose or set `domain` (`grammar`, `anatomy`, `botany`, `zoology`, `medicine`, `carpet`, `music`, `equestrian`, `law`, `math`, `geography`, `kinship`, `religion`, `military`, `economics`, `computing`, `colloquial`, `archaic`, `figurative`). NEVER let MT translate `gram.` as `گرم` or `anat.` as `آنات` or `fig.` as `انجیر` or `r.` as `ربات`.
   - Repair truncated English definitions using `raw_hints` and Turkmen lexical knowledge.
   - `fa` rules: authoritative, natural Persian lexicographic style with proper ZWNJ (نیم‌فاصله), Persian commas `،` and semicolons `؛`. ZERO Latin letters in `fa`. ZERO English/Russian markers in `fa`.
   - **PART-OF-SPEECH SYNC**:
     - Turkmen `-mak/-mek` verbs (`pos: "verb"`): `fa` MUST be Persian infinitives (مصدر: کردن، شدن، رفتن، ساختن، اصلاح کردن). NEVER imperatives (`رفع کنید`, `بیا پایین`, `یک ابزار درست کن`) or conjugated forms (`خوب ساخته شود`, `می‌کند`).
     - Turkmen nouns/adjectives (`pos: "noun"` / `"adjective"`): `fa` MUST be Persian nouns/adjectives. NEVER infinitives like `affiks -> چسباندن` (fix to `وند`), `goşulma -> پایان دادن` (fix to `پسوند، وند`), `kömek -> کمک کند` (fix to `کمک، یاری`).
   - Multi-sense entries: format `en` as `1. ... 2. ...`, `fa` as `۱. ...؛ ۲. ...`, and `senses` as aligned `[{"en": "...", "fa": "..."}, ...]` with exact 1-to-1 correspondence. Single-sense entries: `senses` has 1 item matching `en`/`fa`.
4. `pos`, `origin`, `usage`, `native_equivalent`:
   - `pos`: accurate lexical category (`noun`, `verb`, `adjective`, `adverb`, `pronoun`, `numeral`, `postposition`, `conjunction`, `particle`, `interjection`, `phrase`, `multi`). Note: `balyk` = `noun`, `kömek` = `noun`, `damak` = `noun`, `tokmak` = `noun`, `elli` = `numeral`, `ýaly` = `postposition`, `doly` = `adjective`, `barmak` = `multi` (`pos_list: ["noun", "verb"]`).
   - `origin`: `"native"` (Turkic/established Arabic-Persian historical vocabulary in Turkmen), `"russian"` (Russian/Soviet loanwords), or `"international"` (Greco-Latin/European terms entered via Russian).
   - `usage`: `"turkmenistan_standard"` for Russian/academic/Soviet loanwords used mainly in Turkmenistan's official standard rather than everyday Iranian Turkmen (e.g., `affiks`, `dissertasiýa`, `oblast`, `raýon`, `fortoçka`, `prokuror`); `"general"` otherwise.
   - `native_equivalent`: ONLY when `origin` is `"russian"` or `"international"` and a well-established native Turkmen synonym exists (e.g., `affiks` -> `goşulma`, `dialekt` -> `şiwe`, `assistent` -> `kömekçi`). Use lowercase NFC Turkmen headword slug; leave omitted/empty if none exists.
5. Honesty: if an entry is genuinely obscure or OCR-corrupted beyond certainty, set `confidence: "uncertain"` and explain why in `note`. Never invent fake definitions.
6. Set `action: "keep"` ONLY if `tk`, `en`, `fa`, and `senses` are already 100% scholarly, clean, and accurate; otherwise set `action: "fix"`.

WORKED EXAMPLES:
- `affiks` -> action:"fix", tk:"affiks", en:"affix", fa:"وند (پیشوند یا پسوند)", pos:"noun", origin:"russian", usage:"turkmenistan_standard", native_equivalent:"goşulma", domain:"grammar", confidence:"high"
- `goşulma` -> action:"fix", tk:"goşulma", en:"1. affix, suffix 2. ending", fa:"۱. وند، پسوند؛ ۲. پایانه (دستور زبان)", pos:"noun", origin:"native", usage:"general", domain:"grammar", confidence:"high"
- `argaç` -> action:"fix", tk:"argaç", en:"woof, weft (carpet-weaving)", fa:"پود (در قالی‌بافی)", pos:"noun", origin:"native", usage:"general", domain:"carpet", confidence:"high"
- `atarmak` -> action:"fix", tk:"atarmak", en:"to start cooking; to put a pot on the fire", fa:"شروع به آشپزی کردن؛ دیگ بار گذاشتن", pos:"verb", origin:"native", usage:"general", confidence:"high"
- `agaran` -> action:"fix", tk:"agaran", en:"1. creamy froth of çal (camel milk drink) 2. foam, froth 3. whipped up, lightened", fa:"۱. سرشیر و کف خامه‌ای چال (دوغ شتر)؛ ۲. کف، سرجوش؛ ۳. هم‌زده و پف‌کرده", pos:"multi", pos_list:["noun","adjective"], origin:"native", usage:"general", confidence:"high"
- `gaňşyrawuk` -> action:"fix", tk:"gaňşyrawuk", en:"nasal bridge, upper part of the nose", fa:"تیغهٔ بینی، پل بینی", pos:"noun", origin:"native", usage:"general", domain:"anatomy", confidence:"high"
- `gyzylödek` -> action:"fix", tk:"gyzylödek", en:"esophagus, gullet", fa:"مری، سرخ‌نای", pos:"noun", origin:"native", usage:"general", domain:"anatomy", confidence:"high"
- `düşüm` -> action:"fix", tk:"düşüm", en:"grammatical case", fa:"حالت دستوری (در دستور زبان)", pos:"noun", origin:"native", usage:"general", domain:"grammar", confidence:"high"
- `doldurgyç` -> action:"fix", tk:"doldurgyç", en:"grammatical object", fa:"مفعول (در دستور زبان)", pos:"noun", origin:"native", usage:"general", domain:"grammar", confidence:"high"
- `gaýdym-derejesi` -> action:"fix", tk:"gaýdym derejesi", en:"reflexive voice (grammar)", fa:"وجه انعکاسی (در دستور زبان)", pos:"noun", origin:"native", usage:"general", domain:"grammar", confidence:"high"
- `aýypgyç` -> action:"fix", tk:"aýypgyç", en:"accusative case", fa:"حالت مفعولی (در دستور زبان)", pos:"noun", origin:"native", usage:"general", domain:"grammar", confidence:"high"
- `meniň` -> action:"fix", tk:"meniň", en:"my, mine (genitive of men)", fa:"مال من، از آن من (حالت اضافی ضمیر من)", pos:"pronoun", origin:"native", usage:"general", confidence:"high"
- `onuň` -> action:"fix", tk:"onuň", en:"his, her, its (genitive of ol)", fa:"مال او، از آن او (حالت اضافی ضمیر او)", pos:"pronoun", origin:"native", usage:"general", confidence:"high"
- `ýaly` -> action:"fix", tk:"ýaly", en:"like, as, similar to", fa:"مانند، مثل، شبیه", pos:"postposition", origin:"native", usage:"general", confidence:"high"
- `cannon` -> action:"redirect", redirect_to:"top", tk:"cannon", en:"cannon", fa:"توپ", pos:"noun", origin:"native", usage:"general", confidence:"high", note:"Reversed English headword"
"""


def is_valid_output(out_path: Path, expected_ids: set[str]) -> bool:
    if not out_path.exists():
        return False
    try:
        data = json.loads(out_path.read_text(encoding="utf-8"))
        items = data.get("items") or []
        got = {x.get("id") for x in items if isinstance(x, dict)}
        return expected_ids.issubset(got) and len(items) >= len(expected_ids)
    except Exception:
        return False


def build_prompt(batch_idx: int, entries: list[dict], retry_note: str = "") -> str:
    payload = json.dumps(entries, ensure_ascii=False)
    extra = f"\nRETRY NOTE: {retry_note}\n" if retry_note else ""
    return (
        f"Batch {batch_idx:03d}: Review {len(entries)} Turkmen dictionary entries.\n"
        f"{SYSTEM_RULES}{extra}\n"
        f"ENTRIES JSON ({len(entries)} items — return ALL {len(entries)} ids):\n{payload}"
    )


def merge_and_save(out_path: Path, expected_ids: list[str], item_map: dict[str, dict]) -> None:
    ordered = [item_map[i] for i in expected_ids if i in item_map]
    tmp = out_path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps({"items": ordered}, ensure_ascii=False), encoding="utf-8")
    tmp.replace(out_path)


async def run_single_batch(idx: int) -> dict:
    in_path = IN_DIR / f"batch_{idx:03d}.json"
    out_path = OUT_DIR / f"batch_{idx:03d}.json"
    entries = json.loads(in_path.read_text(encoding="utf-8"))
    expected_ids = [e["id"] for e in entries]
    expected_set = set(expected_ids)

    if is_valid_output(out_path, expected_set):
        return {"idx": idx, "ok": True, "skipped": True, "count": len(expected_ids)}

    item_map: dict[str, dict] = {}
    if out_path.exists():
        try:
            old = json.loads(out_path.read_text(encoding="utf-8"))
            for x in old.get("items") or []:
                if isinstance(x, dict) and x.get("id") in expected_set:
                    item_map[x["id"]] = x
        except Exception:
            pass

    for attempt in range(2):
        missing = [e for e in entries if e["id"] not in item_map]
        if not missing:
            break
        try:
            res = await agent(
                build_prompt(
                    idx,
                    missing,
                    retry_note=(
                        f"Previous attempt missed {len(missing)} ids; return ALL {len(missing)} entries below."
                        if attempt > 0
                        else ""
                    ),
                ),
                schema=BATCH_SCHEMA,
                role=f"Lexicon batch {idx:03d}",
                type_name="research",
                model="pro",
            )
            for x in (res or {}).get("items") or []:
                if isinstance(x, dict) and x.get("id") in expected_set:
                    item_map[x["id"]] = x
            if len(item_map) == len(expected_set):
                break
        except Exception as exc:
            if attempt == 1:
                return {
                    "idx": idx,
                    "ok": False,
                    "error": str(exc)[:240],
                    "got": len(item_map),
                    "expected": len(expected_set),
                }

    if item_map:
        merge_and_save(out_path, expected_ids, item_map)
    ok = len(item_map) == len(expected_set)
    return {"idx": idx, "ok": ok, "got": len(item_map), "expected": len(expected_set)}


in_files = sorted(IN_DIR.glob("batch_*.json"))
all_indices = [int(p.stem.split("_")[1]) for p in in_files]
todo = []
for idx in all_indices:
    entries = json.loads((IN_DIR / f"batch_{idx:03d}.json").read_text(encoding="utf-8"))
    if not is_valid_output(OUT_DIR / f"batch_{idx:03d}.json", {e["id"] for e in entries}):
        todo.append(idx)

log(f"Total batches: {len(all_indices)}, remaining: {len(todo)}")

total_waves = (len(todo) + WAVE_SIZE - 1) // WAVE_SIZE
failed: list[int] = []
done_count = len(all_indices) - len(todo)

for w in range(total_waves):
    wave = todo[w * WAVE_SIZE : (w + 1) * WAVE_SIZE]
    phase(f"Wave {w + 1}/{total_waves} (batches {wave[0]:03d}..{wave[-1]:03d})")
    results = await parallel(wave, run_single_batch)
    wave_ok = 0
    for r in results:
        if r.get("ok"):
            wave_ok += 1
            done_count += 1
        else:
            failed.append(r["idx"])
            log(f"  FAILED batch {r['idx']:03d}: {r}")
    log(f"Wave {w + 1}/{total_waves}: {wave_ok}/{len(wave)} ok (total done: {done_count}/{len(all_indices)})")

if failed:
    phase(f"Retry pass ({len(failed)} failed batches)")
    retry_res = await parallel(failed, run_single_batch)
    still_failed = [r["idx"] for r in retry_res if not r.get("ok")]
    for r in retry_res:
        if r.get("ok"):
            done_count += 1
        else:
            log(f"  STILL FAILED batch {r['idx']:03d}: {r}")
    failed = still_failed

summary = {
    "total_batches": len(all_indices),
    "completed_batches": done_count,
    "failed_batches": failed,
}
print(json.dumps(summary, ensure_ascii=False, indent=2))
