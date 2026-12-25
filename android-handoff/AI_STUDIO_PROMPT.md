# Google AI Studio — Native Kotlin Android Prompts for Topragh (توپراق)

Attach these **5 small files** (< 40 KB total!) from `android-handoff/` when starting a **Native Android (Kotlin + Jetpack Compose)** project in Google AI Studio:
1. `ANDROID_SPEC.md`
2. `schema.sql`
3. `TurkmenScript.kt`
4. `sample_entries.json`
5. `phrases_and_alphabet.json`

*(DO NOT upload `topragh.db` or `data/canonical/entries.json` to AI Studio — we plug `topragh.db` straight into `app/src/main/assets/databases/` locally right before building the release APK!)*

---

## Prompt 1 — Master Build Prompt (Copy & Paste into Google AI Studio)

```text
Build a 100% offline, ultra-fast, beautifully crafted native Android app in Kotlin + Jetpack Compose + Material 3 for **Topragh (توپراق)** — the Turkmen–Persian–English Dictionary, following the attached `ANDROID_SPEC.md`, `schema.sql`, `TurkmenScript.kt`, `sample_entries.json`, and `phrases_and_alphabet.json`.

Strict Requirements:
1. **Architecture & Zero-Config Offline DB Readiness:**
   - Use clean MVVM (`ViewModel` + `StateFlow` + Coroutines on `Dispatchers.IO`) and Navigation Compose.
   - Zero network calls and zero Firebase/API keys — 100% offline.
   - Implement `DictionaryRepository` backed by SQLite FTS4 matching `schema.sql` (`entries`, `entries_fts`, `letters`, `meta`):
     - On startup, check if `assets/databases/topragh.db` exists; if yes, copy it once to app databases dir and query it directly with FTS4 (`TurkmenScript.toFts4PrefixQuery`).
     - If `assets/databases/topragh.db` is absent (e.g., during emulator preview here), automatically seed an in-app SQLite FTS4 database from bundled `sample_entries.json` using the EXACT same `schema.sql` so every search, browse, loanword, and daily-word feature works live immediately!
   - Include the attached `TurkmenScript.kt` verbatim for Turkmen Latin <-> Iranian Turkmen Perso-Arabic conversion, forgiving folding/normalization, and POS/domain labels.
   - Persist Bookmarks (Notebook), Recent Searches, Theme (System/Light/Dark), and App Language (`fa` RTL default / `en` LTR) via DataStore Preferences.

2. **Crafted "Tactile Turkmen Lexicon" Design System (NO generic purple Material defaults):**
   - Implement the exact Light (Parchment `#F7F4EE`, Steppe Emerald `#1F6351`, Turkmen Göl Ochre `#B56A28`) and Dark (`#0F1614`, `#4FB296`, `#E5A663`) color tokens from `ANDROID_SPEC.md`.
   - Default to Persian (`fa`) with `CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl)` and instant switch to English (`en`, LTR). Keep Turkmen Latin headwords (`tk`) and English meanings strictly LTR inside RTL cards.
   - Zero negative letter-spacing on Persian text; use Persian numerals (`TurkmenScript.formatDigits`) in `fa` mode.
   - Draw subtle geometric Turkmen Teke Göl dividers/medallions via Compose `Canvas`.

3. **Fluid Native Motion & Haptics:**
   - Smooth transitions between screens, spring-animated bottom navigation indicator, haptic feedback on Turkmen special keycaps (`ä ç ň ö ş ü ý ž`), spring scale-pop bookmark animation, animated 3D/crossfade Shuffle on the Word of the Day card, and 180° spring-rotating swap button in Script Converter.

4. **All 5 Main Flows + Share Card Studio:**
   - **Search (Home):** Sticky tactile search bar, collapsible Turkmen keycap strip, filter chips (All / Reviewed / Starts With), instant FTS4 results with highlighted headword + Perso-Arabic script + Persian/English gloss, Starter chips, Recent searches, and Word of the Day / Shuffle Discovery Card.
   - **Word Detail:** Hero Latin headword + verified badge + Perso-Arabic banner (1-tap copy), action bar (Save, Copy Word, Copy Meaning, Share Card), Persian & English glosses + numbered multi-senses, metadata pills, clickable Native Turkmen Equivalent callout (e.g. `affiks → goşulma`), linguistic/morphological notes + "Open in Converter", related words, and Prev/Next pager.
   - **Browse & Hubs:** 29-letter Alphabet grid → letter word list, Everyday Phrases (`phrases_and_alphabet.json`), International Loanwords (with "Has Native Equivalent" filter), and 30-letter Alphabet & IPA Guide.
   - **Script Converter:** Real-time bidirectional Latin ↔ Perso-Arabic converter with Turkmen keycaps, swap animation, quick examples, copy, and "Search in Dictionary".
   - **Notebook & Settings:** Bookmarked words with search & swipe-to-delete + Undo snackbar, Theme & Language switcher, and Offline DB stats card.
   - **Share Card Studio (Modal Sheet):** Live Compose Canvas preview with all 6 Topragh cultural themes (Teke Carpet, Steppe Emerald, Parchment, Karakum Sunset, Desert Night, Turquoise Silk), 3 aspect ratios (9:16, 4:5, 1:1), and export/share as PNG via Android Share Sheet.

Start by creating the complete clean project structure and verifying it compiles and runs smoothly in the Android emulator preview.
```

---

## Prompt 2 — Optional Polish Pass (Motion, Micro-Interactions & Typography)

```text
Now do a senior UI/UX & motion polish pass on the Topragh Android app:
1. Add Compose `SharedTransitionLayout` hero transitions for the Turkmen headword from Search results & Discovery card into Word Detail.
2. Add subtle edge-to-edge system bar styling (`enableEdgeToEdge()`) matching the Parchment / Deep Steppe Night surfaces.
3. Refine card elevations, hairline borders (`outlineVariant`), Turkmen Göl Canvas divider craft, and smooth staggered entrance animations for Word Detail sections and Alphabet grid tiles.
4. Make sure long Persian multi-sense glosses, mixed RTL/LTR strings, and small phones (360dp width) have zero text clipping or overlap.
```

---

## Prompt 3 — Optional Share Card Bitmap & FileProvider Verification

```text
Verify the Share Card Studio PNG export path:
- Render the selected theme (including Teke Göl geometric Canvas border, Latin headword, Perso-Arabic script, Persian gloss, optional English gloss, and `topragh.ir` crest) cleanly onto a crisp high-res Android `Bitmap` (1080×1920 for Story, 1080×1350 for Post, 1080×1080 for Square).
- Save to `cacheDir/shared_cards/` and share via `FileProvider` + `Intent.ACTION_SEND` (image/png), plus offer Save to Gallery (`MediaStore.Images`).
```
