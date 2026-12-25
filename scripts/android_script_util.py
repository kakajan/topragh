"""Exact Python port of web/src/lib/normalize.ts and web/src/lib/turkmenScript.ts."""
import re
import unicodedata

FOLD_MAP = {
    "ä": "a", "ç": "c", "ň": "n", "ñ": "n",
    "ö": "o", "ş": "s", "ü": "u", "ý": "y", "ÿ": "y", "ž": "z",
}
BACK_VOWELS = {"a", "o", "u", "y"}
VOWELS = {"a", "ä", "e", "i", "o", "ö", "u", "ü", "y"}

DIACRITICS_RE = re.compile(r"[\u064B-\u065F\u0670\u06D6-\u06ED]")
NON_WORD_RE = re.compile(r"[^\w\s-]", re.UNICODE)
WS_RE = re.compile(r"\s+")
TOKEN_SPLIT_RE = re.compile(r'(\s+|-|[.,;:!?«»()"])')
PUNCT_ONLY_RE = re.compile(r'^[\s\-.,;:!?«»()"]+$')

TURKMEN_LETTER_ORDER = [
    "a", "ä", "b", "ç", "d", "e", "f", "g", "h", "i", "j", "ž",
    "k", "l", "m", "n", "ň", "o", "ö", "p", "r", "s", "ş", "t",
    "u", "ü", "w", "y", "ý", "z",
]


def normalize_perso_arabic(text: str) -> str:
    if not text:
        return ""
    s = unicodedata.normalize("NFC", text)
    s = DIACRITICS_RE.sub("", s)
    s = s.replace("\u200c", " ")
    s = re.sub(r"[يیى]", "ی", s)
    s = re.sub(r"[كک]", "ک", s)
    s = re.sub(r"[آأإٱ]", "ا", s)
    s = s.replace("ؤ", "و").replace("ئ", "ی").replace("ة", "ه")
    s = NON_WORD_RE.sub(" ", s)
    return WS_RE.sub(" ", s).strip()


def fold_turkmen(text: str) -> str:
    if not text:
        return ""
    if re.search(r"[\u0600-\u06FF]", text):
        return normalize_perso_arabic(text)
    nfc = unicodedata.normalize("NFC", text).lower().strip()
    out = "".join(FOLD_MAP.get(ch, ch) for ch in nfc)
    out = NON_WORD_RE.sub(" ", out)
    return WS_RE.sub(" ", out).strip()


def _is_back_context(word: str, idx: int) -> bool:
    for j in range(idx + 1, len(word)):
        if word[j] in VOWELS:
            return word[j] in BACK_VOWELS
    for j in range(idx - 1, -1, -1):
        if word[j] in VOWELS:
            return word[j] in BACK_VOWELS
    return False


def _convert_word_to_arabic(word: str) -> str:
    w = unicodedata.normalize("NFC", word).lower()
    if not w:
        return ""
    out = []
    simple = {
        "b": "ب", "ç": "چ", "d": "د", "f": "ف", "h": "ح", "j": "ج",
        "ž": "ژ", "l": "ل", "m": "م", "n": "ن", "ň": "نگ", "p": "پ",
        "r": "ر", "s": "س", "ş": "ش", "t": "ت", "w": "و", "ý": "ی",
        "z": "ز", "c": "س", "v": "و", "q": "ق", "x": "کس",
    }
    for i, ch in enumerate(w):
        prev = w[i - 1] if i > 0 else ""
        is_start, is_end = (i == 0), (i == len(w) - 1)
        prev_v = prev in VOWELS
        if ch == "a":
            out.append("آ" if is_start else "ا")
        elif ch == "ä":
            out.append("أ")
        elif ch == "e":
            out.append("اِ" if is_start else ("ه" if is_end else ("ئِ" if prev_v else "\u0650")))
        elif ch in ("i", "y"):
            out.append("ای" if is_start else "ی")
        elif ch == "o":
            out.append("اوْ" if is_start else "وْ")
        elif ch == "ö":
            out.append("اؤ" if is_start else "ؤ")
        elif ch == "u":
            out.append("او" if is_start else "و")
        elif ch == "ü":
            out.append("اوٚ" if is_start else "وٚ")
        elif ch == "g":
            out.append("غ" if _is_back_context(w, i) else "گ")
        elif ch == "k":
            out.append("ق" if _is_back_context(w, i) else "ک")
        else:
            out.append(simple.get(ch, ch))
    return "".join(out)


def latin_to_perso_arabic(text: str) -> str:
    s = unicodedata.normalize("NFC", text)
    parts = TOKEN_SPLIT_RE.split(s)
    res = []
    for p in parts:
        if p == ",":
            res.append("،")
        elif p == ";":
            res.append("؛")
        elif p == "?":
            res.append("؟")
        elif not p or PUNCT_ONLY_RE.match(p):
            res.append(p)
        else:
            res.append(_convert_word_to_arabic(p))
    return re.sub(r"\u200c+", "\u200c", "".join(res))


def vowel_harmony(tk: str) -> str:
    lower = tk.lower()
    has_back = any(c in BACK_VOWELS for c in lower if c in VOWELS)
    has_front = any(c not in BACK_VOWELS for c in lower if c in VOWELS)
    if has_back and has_front:
        return "mixed"
    return "back" if has_back else "front"


def count_syllables(tk: str) -> int:
    return max(1, sum(1 for c in tk.lower().strip() if c in VOWELS))
