# بسته آماده‌سازی اپلیکیشن نیتیو اندروید توپراق (Kotlin + Jetpack Compose)

این پوشه برای این ساخته شده که بتونی با **حداقل مصرف سهمیه و حداکثر کیفیت**، کل اپلیکیشن نیتیو اندروید **توپراق** رو تو **Google AI Studio (حالت Native Android / Kotlin)** بسازی و در نهایت با دیتابیس کامل ۱۲٬۸۲۶ مدخلی، خروجی **APK/AAB کاملاً آفلاین** بگیری.

---

## ۱. محتویات این پوشه

| فایل / پوشه | حجم | ببری تو Google AI Studio؟ | کاربرد |
| :--- | :---: | :---: | :--- |
| `ANDROID_SPEC.md` | ~۹ KB | **بله** | طراحی کامل (رنگ‌ها، فونت، RTL/LTR، انیمیشن‌ها، معماری آفلاین، ۶ صفحه) |
| `schema.sql` | ~۲.۵ KB | **بله** | ساختار دقیق دیتابیس SQLite FTS4 + کوئری‌های آماده جستجوی زیر ۱ میلی‌ثانیه |
| `TurkmenScript.kt` | ~۷.۵ KB | **بله** | موتور تبدیل خط لاتین↔فارسی-عربی و نرمال‌سازی (تست‌شده ۴۰/۴۰ هم‌تراز با سایت) |
| `sample_entries.json` | ~۱۷ KB | **بله** | ۲۴ مدخل واقعی متنوع برای پیش‌نمایش زنده در امولاتور AI Studio |
| `phrases_and_alphabet.json` | ~۴ KB | **بله** | عبارت‌های روزمره + جدول کامل ۳۰ حرف الفبا با IPA |
| `AI_STUDIO_PROMPT.md` | ~۵ KB | پرامپت کپی-پیست | پرامپت اصلی + ۲ پرامپت پولیش انیمیشن و کارت اشتراک‌گذاری |
| `brand/` | ~۱۴۳ KB | اختیاری (آیکون اپ) | `icon-512.png`, `logo-mark.svg`, `logo-badge.svg` |
| `assets/databases/topragh.db` | **۷.۶ MB** *(فشرده در APK: ۲.۳۵ MB)* | **نه! (فقط لوکال)** | دیتابیس کامل ۱۲٬۸۲۶ مدخلی + ایندکس FTS4 (بازتولید با `python scripts/build_android_db.py`) |

---

## ۲. مراحل کار با Google AI Studio

1. تو Google AI Studio یک پروژه **Native Android (Kotlin / Jetpack Compose)** جدید باز کن.
2. فقط **۵ فایل سبک بالا** (جمعاً حدود ۴۰ کیلوبایت!) رو ضمیمه کن:
   - `ANDROID_SPEC.md`
   - `schema.sql`
   - `TurkmenScript.kt`
   - `sample_entries.json`
   - `phrases_and_alphabet.json`
3. **Prompt 1** از فایل `AI_STUDIO_PROMPT.md` رو کپی و اجرا کن.
4. تو همون امولاتور آنلاین AI Studio اپ رو تست کن (با ۲۴ مدخل واقعی کامل کار می‌کنه!) و در صورت تمایل **Prompt 2** (انیمیشن‌های Shared Element و پولیش UI) و **Prompt 3** (خروجی تصویر Share Card) رو بزن.
5. وقتی از ظاهر و انیمیشن‌ها راضی بودی، پروژه اندروید رو **Export / Download ZIP** کن و بیار بذار توی مسیر `d:\Projects\turkmenlik\android\`.

---

## ۳. مرحله نهایی (فعال کردن کل ۱۲٬۸۲۶ واژه و گرفتن APK)

وقتی پروژه رو برگردوندی اینجا، فقط ۲ کار مونده (می‌تونی بگی خودم برات انجام بدم):
1. کپی کردن `android-handoff/assets/databases/topragh.db` به `android/app/src/main/assets/databases/topragh.db` + اضافه کردن فونت‌های **Vazirmatn** و **IBM Plex Sans** (به‌صورت `.ttf` در `res/font/`) و آیکون‌های `brand/`.
2. بیلد کردن **APK / AAB امضاشده (Release)** با Gradle و تست روی دستگاه واقعی / امولاتور!

### بازتولید دیتابیس هر زمان که `entries.json` آپدیت شد:
```powershell
python scripts/build_android_db.py
```
