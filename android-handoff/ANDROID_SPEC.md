# Topragh (توپراق) — Native Android App Specification (Kotlin + Jetpack Compose)

> **Purpose:** Blueprint for building the official **100% offline, ultra-fast, tactile native Android app** for **Topragh (توپراق)** — the Turkmen–Persian–English Dictionary (12,826 entries).
> **Target Stack:** Kotlin · Jetpack Compose · Material 3 · Navigation Compose · MVVM (`ViewModel` + `StateFlow`) · Coroutines · SQLite FTS4 (Room or `SQLiteOpenHelper`) · DataStore Preferences.
> **Min SDK:** 24 (Android 7.0) · **Target SDK:** 35/36 · **Network Permission:** None required (100% offline-first).

---

## 1. Visual Identity & Design Tokens ("Tactile Turkmen Lexicon")

Never use generic Material purple/blue defaults. Use Topragh's warm parchment, steppe emerald, and Turkmen Göl ochre palette:

### Light Theme (Parchment & Steppe Emerald)
- `background`: `#F7F4EE` (warm manuscript parchment)
- `surface` / `surfaceContainerLowest`: `#FFFDF9` (elevated cards)
- `surfaceVariant` / `surfaceContainer`: `#EFEAE0` (chips, recessed inputs)
- `surfaceContainerHigh`: `#E6DFD2`
- `primary` (Steppe Emerald): `#1F6351` · `onPrimary`: `#FFFDF9`
- `primaryContainer`: `#E2EFEA` · `onPrimaryContainer`: `#144538`
- `secondary` (Turkmen Göl Ochre): `#B56A28` · `secondaryContainer`: `#F6EAD8` · `onSecondaryContainer`: `#8C4E18`
- `onBackground` / `onSurface`: `#16231F` · `onSurfaceVariant`: `#4C5D56`
- `outline`: `#C9BFAE` · `outlineVariant`: `#DDD5C7`
- `error`: `#B33A2F` · `errorContainer`: `#FBE9E7`

### Dark Theme (Deep Steppe Night)
- `background`: `#0F1614`
- `surface` / `surfaceContainerLowest`: `#16201D`
- `surfaceVariant` / `surfaceContainer`: `#1D2A26`
- `surfaceContainerHigh`: `#24342F`
- `primary`: `#4FB296` · `onPrimary`: `#0B1412`
- `primaryContainer`: `#173029` · `onPrimaryContainer`: `#7ED0B8`
- `secondary`: `#E5A663` · `secondaryContainer`: `#2B2217` · `onSecondaryContainer`: `#F0BE86`
- `onBackground` / `onSurface`: `#F1EDE4` · `onSurfaceVariant`: `#9EAEA6`
- `outline`: `#354A43` · `outlineVariant`: `#273732`
- `error`: `#E06C61` · `errorContainer`: `#311A18`

### Typography, BiDi & Cultural Craft
- **Fonts:** Bundle **Vazirmatn** (Regular 400, SemiBold 600, Bold 700) for Persian/Arabic RTL and **IBM Plex Sans** (400, 600, 700) for Turkmen Latin/English LTR.
- **Strict Persian Rules:** `letterSpacing = 0.sp` on all Persian/Arabic text (never negative letter-spacing!). Use Persian digits (`۰۱۲۳۴۵۶۷۸۹`) with `fontFeatureSettings = "tnum"` in `fa` mode.
- **BiDi Rules:** Default UI language is **Persian (`fa`, `LayoutDirection.Rtl`)** with instant toggle to **English (`en`, `LayoutDirection.Ltr`)**. Turkmen Latin headwords (`tk`) and English glosses MUST always render LTR (`TextDirection.Ltr`) even inside RTL screens; Perso-Arabic Turkmen (`tk_arab`) and Persian glosses (`fa`) MUST always render RTL.
- **Turkmen Göl Motif:** Draw subtle geometric Teke Göl diamond/medallion dividers and header watermarks via Compose `Canvas` (lightweight, crisp at any DPI).

---

## 2. Motion, Micro-Interactions & Tactile Polish

Make every interaction feel handcrafted and fluid at 60/120fps:
- **Shared-Element / Hero Transitions:** Smooth animated transition from word list row / discovery card into the Word Detail screen using Compose `SharedTransitionLayout` or fluid `AnimatedContent` slide+fade.
- **Spring Physics:** Use gentle tactile springs (`spring(dampingRatio = 0.74f, stiffness = 420f)`) for chip selection, bookmark icon scale-pop, bottom-bar active indicator pill, and script-swap 180° rotation.
- **Haptic Feedback:** Trigger subtle `HapticFeedbackType.TextHandleMove` on Turkmen special keycap taps (`ä ç ň ö ş ü ý ž`), bookmark toggles, copy actions, and daily word shuffle.
- **Discovery Card Shuffle:** Animated vertical/3D flip-crossfade when tapping "واژه تصادفی دیگر" (Shuffle).
- **Word Paging:** Swipeable or animated Prev/Next transitions between adjacent dictionary entries.
- **Reduced Motion:** Respect Android's animator duration scale; keep animations fast (180–320ms) and never block typing or scrolling.

---

## 3. Offline-First Data Architecture (Seamless Preview + Full 12,826-Entry DB)

> **CRITICAL FOR GOOGLE AI STUDIO:** Keep the app 100% self-contained and runnable in AI Studio's Android Emulator immediately, while making full 12,826-entry SQLite activation automatic with zero code changes!

1. Define a clean `DictionaryRepository` interface (`search`, `getById`, `getBySeq`, `getAdjacent`, `getByLetter`, `getLetters`, `getLoanwords`, `getDailyWord`, `getRandomWord`, `getRelatedWords`, `getStats`).
2. **Primary Engine (`SqliteDictionaryRepository`):**
   - On startup (background `Dispatchers.IO`), check if `assets/databases/topragh.db` exists.
   - If present, copy it once to `context.getDatabasePath("topragh.db")` (guarded by `db_version` in `DataStore`) and open in read-only mode.
   - Run FTS4 queries per `schema.sql` using `TurkmenScript.toFts4PrefixQuery(query)` — sub-millisecond across all 12,826 entries!
3. **Instant Preview Fallback (`SampleSeedRepository`):**
   - If `assets/databases/topragh.db` is NOT bundled yet (e.g., during Google AI Studio browser emulator preview), load `sample_entries.json` (24 real entries) into memory or an in-memory SQLite FTS4 DB using the exact same `schema.sql` and ranking logic.
   - Result: Live emulator preview works with rich real words (`toprak`, `salam`, `deňiz`, `çörek`, `affiks → goşulma`, `dine ynanmaýan`), and when we drop the 7.6MB `topragh.db` into `app/src/main/assets/databases/` locally, all 12,826 words unlock automatically!
4. **User State (`UserPrefsStore` via DataStore Preferences or Room):**
   - Saved Words (Notebook bookmarks with timestamp), Recent Searches (max 12), Theme Mode (`SYSTEM` / `LIGHT` / `DARK`), Locale (`FA` / `EN`), Cached Daily Word (by local date `YYYY-MM-DD`).

---

## 4. Screen Architecture (Bottom Navigation + Detail + Modal Studio)

Use a sleek, floating or Material 3 bottom navigation bar with **5 destinations** (clean Persian labels in `fa`, English in `en`):

1. **Search (`جستجو` / Search) — Home Screen**
   - Top bar with Topragh geometric logo mark, subtle live offline badge (`آفلاین`), and quick Theme + Language (`فا/EN`) pill toggles.
   - Prominent tactile Search Bar (`جستجو به ترکمنی، فارسی یا انگلیسی…`) with clear button and collapsible **Turkmen Special Keycaps Row**: `ä`, `ç`, `ň`, `ö`, `ş`, `ü`, `ý`, `ž` (inserts at cursor with haptic click!).
   - Filter pills when searching: `همه` (All) · `بازبینی‌شده` (Reviewed) · `شروع با…` (Starts with).
   - **Empty-query state (rich & inviting):**
     - **Starter Quick Chips:** `toprak`, `salam`, `deňiz`, `çörek`, `چای`, `کتاب`
     - **Recent Searches** horizontal removable chips + Clear button
     - **Word of the Day & Discovery Card:** Framed with a subtle Teke Göl accent, shows daily word (deterministic formula: `((epochDay * stride + 104729) % reviewedCount)` matching web), Perso-Arabic script, Persian + English gloss, POS pill, Bookmark button, Share Card trigger, and animated **Shuffle (`واژه تصادفی`)** button!
   - **Active-query state:** Instant debounced (80ms) FTS4 list showing Latin headword (LTR), Perso-Arabic script (RTL), Persian gloss, English gloss, verified checkmark badge, and bookmark icon.

2. **Word Detail Screen (`صفحه واژه`)**
   - Hero card: Large Turkmen Latin headword (LTR) + Verified/Draft badge + **Perso-Arabic Turkmen Banner** (`خط فارسی-عربی ترکمنی`) with 1-tap Copy.
   - Tactile Action Row: **Bookmark (`ذخیره`)** · **Copy Word (`کپی واژه`)** · **Copy Meaning (`کپی معنی`)** · **Share Card (`کارت اشتراک`)**.
   - Gloss Card: Prominent Persian meaning (`معنی فارسی`), English equivalent (`معادل انگلیسی`), numbered multi-sense list when `senses.size > 1`.
   - Meta Pills: Part of Speech (`pos`), Domain (`domain`, e.g., قالی‌بافی / دستور زبان), Syllable count (`۳ هجا`), Vowel Harmony, and Loanword register badge.
   - **Native Equivalent Callout** (when `native_equivalent` exists, e.g., `affiks → goşulma`): warm gold-tinted interactive card jumping straight to the native Turkmen entry.
   - **Linguistic & Morphological Notes Card:** Vowel harmony (`پسین` / `پیشین` / `ترکیبی`), suffix notes (`-mak/-mek`, `-lyk/-lik`, `-syz/-siz`, `-ly/-li`, `-çy/-çi`), plus button `"باز کردن در مبدل خط"` pre-filled with the word.
   - **Related Words** chips/grid + **Previous / Next Word** pager bar at the bottom.

3. **Browse & Cultural Hubs (`مرور` / Browse)**
   - Segmented switch or hub cards at top: **الفبا (Alphabet A–Ž)** · **عبارت‌های روزمره (Everyday Phrases)** · **وام‌واژه‌ها (Loanwords)** · **راهنمای الفبا (30-Letter IPA Guide)**.
   - **Alphabet Grid:** 29 letters (`a`..`ž`) as tactile tiles showing uppercase/lowercase letter + Persian entry count → taps into paginated letter word list with inline quick filter.
   - **Loanwords Hub:** Filterable list of Russian/international loanwords with a quick toggle `"فقط دارای معادل اصیل ترکمنی"` (179 pairs!).
   - **Everyday Phrases Hub:** Grouped cards (Greetings, Family, Food & Nature, Education) with Turkmen Latin, Perso-Arabic, Persian, English, and tap-to-open entry.
   - **Alphabet Guide:** All 30 Turkmen letters with Perso-Arabic equivalent, IPA pronunciation, and clickable example word.

4. **Script Converter (`مبدل خط` / Converter)**
   - Bidirectional real-time **Turkmen Latin ↔ Iranian Turkmen Perso-Arabic** using `TurkmenScript.kt` (100% parity with web!).
   - Animated Swap Direction button (180° spring rotation), Turkmen keycap bar when in Latin input mode, curated sample chips (`toprak`, `çörek`, `deňiz`, `Hoş geldiňiz`, `şäher`), instant output card with Copy + Share + `"جستجو در فرهنگ"`.

5. **Notebook & Settings (`دفترچه` / Saved)**
   - Saved bookmarked words list with search filter, swipe-to-remove + Undo Snackbar, count badge, and empty-state illustration.
   - Settings sheet/section: Theme (`سیستم` / `روشن` / `تیره`), App Language (`فارسی` / `English`), Offline Database Info (`۱۲٬۸۲۶ مدخل · دیتابیس آفلاین SQLite FTS4`), About Topragh (`topragh.ir`).

6. **Share Card Studio (Modal Bottom Sheet / Screen)**
   - Live interactive card preview drawn with Compose `Canvas` (plus high-res `Bitmap` export via `Canvas` / `Picture` and native Android Share Sheet via `FileProvider`).
   - **6 Authentic Cultural Themes** (exact colors from `web/src/lib/shareCard/themes.ts`):
     1. `گُل تکه` (Teke Carpet): Deep burgundy gradient `#5E1720 → #370B12 → #21060B`, gold accent `#E6B973`
     2. `دشت توپراق` (Steppe Emerald): `#1E5F4E → #123C31 → #0B241E`, gold `#E6AD65`
     3. `نسخه خطی` (Parchment): `#F7F2E8 → #EFE6D5 → #E8DCC6`, ink `#144538`, ochre `#9C5519`
     4. `غروب قراقوم` (Karakum Sunset): `#C76A39 → #85352B → #26141C`, amber `#F5CB86`
     5. `شب صحرا` (Desert Night): `#0E171E → #13232E → #0A1016`, starlight gold `#E8C27E`
     6. `فیروزه و ابریشم` (Turquoise Silk): `#EAF4F1 → #D7EBE5 → #C9E2DA`, deep teal `#0E4B4C`
   - **3 Aspect Ratios:** Story (9:16), Post (4:5), Square (1:1).
   - Toggle options: Show English gloss / Show POS pill / Watermark (`topragh.ir`). Actions: **Share Image** & **Save to Gallery**.
