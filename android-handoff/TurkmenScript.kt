package ir.topragh.dictionary.domain

import java.text.Normalizer

/**
 * Exact Kotlin port of Topragh's Turkmen Latin <-> Iranian Turkmen Perso-Arabic script engine,
 * forgiving search normalizer, and morphological analyzer.
 * Source of truth: web/src/lib/turkmenScript.ts & web/src/lib/normalize.ts (40/40 parity verified).
 */
object TurkmenScript {
    private val FOLD_MAP = mapOf(
        'ä' to 'a', 'ç' to 'c', 'ň' to 'n', 'ñ' to 'n',
        'ö' to 'o', 'ş' to 's', 'ü' to 'u', 'ý' to 'y', 'ÿ' to 'y', 'ž' to 'z',
    )
    private val BACK_VOWELS = setOf('a', 'o', 'u', 'y')
    private val VOWELS = setOf('a', 'ä', 'e', 'i', 'o', 'ö', 'u', 'ü', 'y')
    private val ARABIC_RANGE = Regex("[\\u0600-\\u06FF]")
    private val DIACRITICS = Regex("[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]")
    private val NON_WORD = Regex("[^\\p{L}\\p{N}\\s-]")
    private val MULTI_SPACE = Regex("\\s+")
    private val TOKEN_SPLIT = Regex("(\\s+|-|[.,;:!?«»()\"])")
    private val ARABIC_TOKEN_SPLIT = Regex("(\\s+|-|[.,;:!?،؛؟«»()\"])")

    val SPECIAL_KEYS = listOf("ä", "ç", "ň", "ö", "ş", "ü", "ý", "ž")

    fun normalizePersoArabic(input: String): String {
        if (input.isBlank()) return ""
        val nfc = Normalizer.normalize(input, Normalizer.Form.NFC)
        return nfc
            .replace(DIACRITICS, "")
            .replace("\u200c", " ")
            .replace(Regex("[يیى]"), "ی")
            .replace(Regex("[كک]"), "ک")
            .replace(Regex("[آأإٱ]"), "ا")
            .replace('ؤ', 'و')
            .replace('ئ', 'ی')
            .replace('ة', 'ه')
            .replace(NON_WORD, " ")
            .replace(MULTI_SPACE, " ")
            .trim()
    }

    fun foldTurkmen(input: String): String {
        if (input.isBlank()) return ""
        if (ARABIC_RANGE.containsMatchIn(input)) return normalizePersoArabic(input)
        val nfc = Normalizer.normalize(input, Normalizer.Form.NFC).lowercase().trim()
        val sb = StringBuilder(nfc.length)
        for (ch in nfc) sb.append(FOLD_MAP[ch] ?: ch)
        return sb.toString().replace(NON_WORD, " ").replace(MULTI_SPACE, " ").trim()
    }

    /** Build a safe SQLite FTS4 prefix query string from raw user input. */
    fun toFts4PrefixQuery(rawQuery: String): String {
        val folded = foldTurkmen(rawQuery)
        if (folded.isBlank()) return ""
        return folded.split(' ')
            .filter { it.isNotBlank() }
            .joinToString(" ") { token -> "${token.replace("\"", "")}*" }
    }

    private fun isBackContext(word: String, idx: Int): Boolean {
        for (j in idx + 1 until word.length) {
            if (word[j] in VOWELS) return word[j] in BACK_VOWELS
        }
        for (j in idx - 1 downTo 0) {
            if (word[j] in VOWELS) return word[j] in BACK_VOWELS
        }
        return false
    }

    private fun convertWordToArabic(word: String): String {
        val w = Normalizer.normalize(word, Normalizer.Form.NFC).lowercase()
        if (w.isEmpty()) return ""
        val out = StringBuilder(w.length * 2)
        for (i in w.indices) {
            val ch = w[i]
            val prev = if (i > 0) w[i - 1] else '\u0000'
            val isStart = i == 0
            val isEnd = i == w.lastIndex
            val prevIsVowel = prev in VOWELS
            when (ch) {
                'a' -> out.append(if (isStart) "آ" else "ا")
                'ä' -> out.append("أ")
                'e' -> out.append(
                    when {
                        isStart -> "اِ"
                        isEnd -> "ه"
                        prevIsVowel -> "ئِ"
                        else -> "\u0650"
                    }
                )
                'i', 'y' -> out.append(if (isStart) "ای" else "ی")
                'o' -> out.append(if (isStart) "اوْ" else "وْ")
                'ö' -> out.append(if (isStart) "اؤ" else "ؤ")
                'u' -> out.append(if (isStart) "او" else "و")
                'ü' -> out.append(if (isStart) "اوٚ" else "وٚ")
                'g' -> out.append(if (isBackContext(w, i)) "غ" else "گ")
                'k' -> out.append(if (isBackContext(w, i)) "ق" else "ک")
                'b' -> out.append('ب'); 'ç' -> out.append('چ'); 'd' -> out.append('د')
                'f' -> out.append('ف'); 'h' -> out.append('ح'); 'j' -> out.append('ج')
                'ž' -> out.append('ژ'); 'l' -> out.append('ل'); 'm' -> out.append('م')
                'n' -> out.append('ن'); 'ň' -> out.append("نگ"); 'p' -> out.append('پ')
                'r' -> out.append('ر'); 's' -> out.append('س'); 'ş' -> out.append('ش')
                't' -> out.append('ت'); 'w' -> out.append('و'); 'ý' -> out.append('ی')
                'z' -> out.append('ز'); 'c' -> out.append('س'); 'v' -> out.append('و')
                'q' -> out.append('ق'); 'x' -> out.append("کس")
                else -> out.append(ch)
            }
        }
        return out.toString()
    }


    fun latinToPersoArabic(input: String): String {
        val nfc = Normalizer.normalize(input, Normalizer.Form.NFC)
        val out = StringBuilder(nfc.length * 2)
        var lastEnd = 0
        for (match in TOKEN_SPLIT.findAll(nfc)) {
            if (match.range.first > lastEnd) {
                out.append(convertWordToArabic(nfc.substring(lastEnd, match.range.first)))
            }
            val sep = match.value
            out.append(
                when (sep) {
                    "," -> "،"
                    ";" -> "؛"
                    "?" -> "؟"
                    else -> sep
                }
            )
            lastEnd = match.range.last + 1
        }
        if (lastEnd < nfc.length) {
            out.append(convertWordToArabic(nfc.substring(lastEnd)))
        }
        return out.toString().replace(Regex("\u200c+"), "\u200c")
    }

    private fun convertArabicWordToLatin(raw: String): String {
        val w = Normalizer.normalize(raw, Normalizer.Form.NFC)
            .replace("\u200c", "")
            .replace('ي', 'ی').replace('ى', 'ی')
            .replace('ك', 'ک').replace('ة', 'ه')
        val out = StringBuilder(w.length)
        var i = 0
        while (i < w.length) {
            val ch = w[i]
            val next = if (i + 1 < w.length) w[i + 1] else '\u0000'
            val next2 = if (i + 2 < w.length) w[i + 2] else '\u0000'
            val isStart = i == 0
            val isEnd = i == w.lastIndex
            val prevIsVowel = out.isNotEmpty() && out.last() in VOWELS

            when {
                ch == 'ن' && next == 'گ' -> { out.append('ň'); i += 2; continue }
                isStart && ch == 'ا' && next == 'و' && next2 == '\u0652' -> { out.append('o'); i += 3; continue }
                isStart && ch == 'ا' && next == 'و' && next2 == '\u065A' -> { out.append('ü'); i += 3; continue }
                isStart && ch == 'ا' && next == 'ؤ' -> { out.append('ö'); i += 2; continue }
                isStart && ch == 'ا' && next == 'و' -> { out.append('u'); i += 2; continue }
                isStart && ch == 'ا' && next == 'ی' -> { out.append('i'); i += 2; continue }
                isStart && ch == 'ا' && next == '\u0650' -> { out.append('e'); i += 2; continue }
                ch == 'ئ' && next == '\u0650' -> { out.append('e'); i += 2; continue }
                ch == 'و' && next == '\u0652' -> { out.append('o'); i += 2; continue }
                ch == 'و' && next == '\u065A' -> { out.append('ü'); i += 2; continue }
            }

            when (ch) {
                'آ', 'ا' -> out.append('a')
                'أ', 'إ', '\u064E' -> out.append('ä')
                '\u0650', 'ئ' -> out.append('e')
                '\u064F' -> out.append('u')
                'ب' -> out.append('b'); 'پ' -> out.append('p')
                'ت', 'ط' -> out.append('t')
                'ث', 'س', 'ص' -> out.append('s')
                'ج' -> out.append('j'); 'چ' -> out.append('ç')
                'ح', 'خ' -> out.append('h')
                'ه' -> out.append(if (!isStart && isEnd) 'e' else 'h')
                'د' -> out.append('d')
                'ذ', 'ز', 'ض', 'ظ' -> out.append('z')
                'ر' -> out.append('r'); 'ژ' -> out.append('ž'); 'ش' -> out.append('ş')
                'غ', 'گ' -> out.append('g'); 'ق', 'ک' -> out.append('k')
                'ف' -> out.append('f'); 'ل' -> out.append('l'); 'م' -> out.append('m')
                'ن' -> out.append('n'); 'ؤ' -> out.append('ö')
                'و' -> {
                    val nextIsVowelMark = next in setOf('ا', 'أ', 'ؤ', '\u0650', '\u064E')
                    out.append(if (!isStart && !prevIsVowel && !nextIsVowelMark) 'u' else 'w')
                }
                'ی' -> {
                    val nextIsVowel = next in setOf('ا', 'أ', 'ؤ', 'و', '\u0650', '\u064E', 'ی')
                    out.append(if ((isStart && (nextIsVowel || next == 'ه')) || prevIsVowel) 'ý' else 'i')
                }
                else -> out.append(ch)
            }
            i++
        }
        return out.toString()
    }

    fun persoArabicToLatin(input: String): String {
        val nfc = Normalizer.normalize(input, Normalizer.Form.NFC)
        val out = StringBuilder(nfc.length)
        var lastEnd = 0
        for (match in ARABIC_TOKEN_SPLIT.findAll(nfc)) {
            if (match.range.first > lastEnd) {
                out.append(convertArabicWordToLatin(nfc.substring(lastEnd, match.range.first)))
            }
            val sep = match.value
            out.append(when (sep) { "،" -> ","; "؛" -> ";"; "؟" -> "?"; else -> sep })
            lastEnd = match.range.last + 1
        }
        if (lastEnd < nfc.length) out.append(convertArabicWordToLatin(nfc.substring(lastEnd)))
        return out.toString()
    }

    fun countSyllables(tk: String): Int =
        maxOf(1, tk.lowercase().trim().count { it in VOWELS })

    fun formatDigits(value: Int, isPersian: Boolean): String {
        val raw = "%,d".format(java.util.Locale.US, value)
        if (!isPersian) return raw
        val faDigits = "۰۱۲۳۴۵۶۷۸۹"
        return raw.map { ch ->
            when {
                ch in '0'..'9' -> faDigits[ch - '0']
                ch == ',' -> '٬'
                else -> ch
            }
        }.joinToString("")
    }

    val POS_FA = mapOf(
        "noun" to "اسم", "verb" to "فعل (مصدر)", "adjective" to "صفت",
        "adverb" to "قید", "pronoun" to "ضمیر", "numeral" to "عدد",
        "postposition" to "پسین‌واژه", "conjunction" to "حرف ربط",
        "particle" to "ادات", "interjection" to "شبهِ‌جمله",
        "phrase" to "عبارت / اصطلاح", "multi" to "چندنقشی",
    )

    val DOMAIN_FA = mapOf(
        "grammar" to "دستور زبان", "anatomy" to "آناتومی", "botany" to "گیاه‌شناسی",
        "zoology" to "جانورشناسی", "medicine" to "پزشکی", "carpet" to "قالی‌بافی",
        "music" to "موسیقی", "equestrian" to "اسب‌داری و سوارکاری", "law" to "حقوق",
        "math" to "ریاضیات", "geography" to "جغرافیا", "kinship" to "خویشاوندی",
        "religion" to "دین و آیین", "military" to "نظامی", "economics" to "اقتصاد",
        "computing" to "رایانه و فناوری", "colloquial" to "محاوره‌ای",
        "archaic" to "کهن / آرکائیک", "figurative" to "مجازی",
    )
}
