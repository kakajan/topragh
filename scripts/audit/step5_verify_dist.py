#!/usr/bin/env python3
"""Step 5: Post-build verification against web/dist/ and canonical data."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "web" / "dist"
ENTRIES = json.loads((ROOT / "data" / "canonical" / "entries.json").read_text(encoding="utf-8"))
by_id = {e["id"]: e for e in ENTRIES}


def assert_true(cond: bool, msg: str) -> None:
    if not cond:
        raise AssertionError(msg)


def read_page(rel: str) -> str:
    p = DIST / rel / "index.html"
    assert_true(p.exists(), f"Missing built HTML: {p}")
    return p.read_text(encoding="utf-8")


def main() -> None:
    # 1. Verify exactly 29 letter hubs and no c/v/q/x/ň
    browse_dirs = sorted(p.name for p in (DIST / "browse").iterdir() if p.is_dir())
    assert_true(len(browse_dirs) == 29, f"Expected 29 letter hubs, got {len(browse_dirs)}: {browse_dirs}")
    for bad in ("c", "v", "q", "x", "ň"):
        assert_true(bad not in browse_dirs, f"Invalid letter hub exists: {bad}")

    # 2. Verify all entries built in FA & EN
    missing_fa = [e["id"] for e in ENTRIES if not (DIST / "w" / e["id"] / "index.html").exists()]
    missing_en = [e["id"] for e in ENTRIES if not (DIST / "en" / "w" / e["id"] / "index.html").exists()]
    assert_true(not missing_fa, f"Missing FA pages: {missing_fa[:10]}")
    assert_true(not missing_en, f"Missing EN pages: {missing_en[:10]}")

    # 3. Canary content checks
    affiks_html = read_page("w/affiks")
    assert_true("وند" in affiks_html, "affiks missing 'وند'")
    assert_true("چسباندن" not in affiks_html, "affiks still has wrong 'چسباندن'")
    assert_true("goşulma" in affiks_html, "affiks missing link to goşulma")
    assert_true("ترکمنستان" in affiks_html, "affiks missing Turkmenistan register note")
    assert_true("DefinedTerm" in affiks_html and "BreadcrumbList" in affiks_html, "affiks missing JSON-LD")

    affiks_en = read_page("en/w/affiks")
    assert_true("goşulma" in affiks_en, "EN affiks missing goşulma link")

    gosulma_html = read_page("w/goşulma")
    assert_true("وند" in gosulma_html or "پسوند" in gosulma_html, "goşulma missing وند/پسوند")
    assert_true("پایان دادن" not in gosulma_html, "goşulma still has wrong 'پایان دادن'")

    balyk_html = read_page("w/balyk")
    assert_true("اسم مصدر" not in balyk_html, "balyk falsely labeled اسم مصدر")

    komek_html = read_page("w/kömek")
    assert_true("مصدر فعل" not in komek_html and "-mek" not in komek_html, "kömek falsely labeled verb")

    elli_html = read_page("w/elli")
    assert_true("عدد" in elli_html, "elli missing عدد POS")
    assert_true("-ly/-li" not in elli_html, "elli falsely mentions -ly/-li")

    yaly_html = read_page("w/ýaly")
    assert_true("پسین‌واژه" in yaly_html, "ýaly missing پسین‌واژه POS")

    for cid in ("argaç", "atarmak", "agaran", "gaňşyrawuk", "gyzylödek", "meniň", "düşüm", "doldurgyç"):
        if cid in by_id:
            html = read_page(f"w/{cid}")
            assert_true(not re.search(r"آنات(?!ومی)", html) and "گرم مورد" not in html and "گرم شی" not in html, f"MT artifact in {cid}")
            assert_true("دلم می‌خواهد بخوابم" not in html, f"Wrong gloss still in {cid}")

    phrases_html = read_page("phrases")
    assert_true("Bagtly bol" in phrases_html and "Bagytly bol" not in phrases_html, "phrases typo not fixed")

    about_html = read_page("about")
    assert_true('id="methodology"' in about_html, "about missing #methodology")

    loan_html = read_page("loanwords")
    assert_true("ترکمن‌صحرا" in loan_html, "loanwords missing regional note")

    print(f"DIST_VERIFY_PASSED: entries={len(ENTRIES)}, letter_hubs={len(browse_dirs)}, all canaries clean!")


if __name__ == "__main__":
    main()
