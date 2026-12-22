<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId } from 'vue';
import { showToast, TURKMEN_SPECIAL_KEYS } from '../lib/clientStore';
import { latinToPersoArabic, persoArabicToLatin } from '../lib/turkmenScript';

const props = defineProps<{ locale: 'fa' | 'en' }>();

const mode = ref<'toArabic' | 'toLatin'>('toArabic');
const input = ref('Salam, meniň adym Toprak. Mekdep, çörek, deňiz we jem.');
const swapped = ref(false);
const inputRef = ref<HTMLTextAreaElement | null>(null);
const inputId = useId();
const outputId = useId();

const output = computed(() =>
  mode.value === 'toArabic'
    ? latinToPersoArabic(input.value)
    : persoArabicToLatin(input.value),
);

const charCount = computed(() => input.value.length);
const wordCount = computed(() => (input.value.trim() ? input.value.trim().split(/\s+/).length : 0));
const canSearch = computed(() => wordCount.value >= 1 && wordCount.value <= 3);
const prefix = computed(() => (props.locale === 'en' ? '/en' : ''));

const examples = [
  'Salam, nähili ýagdaýlaryňyz?',
  'Mekdep, çörek, jem, deňiz, toprak',
  'Türkmenistan we Türkmen-sähra',
];

function swap() {
  const prev = output.value;
  mode.value = mode.value === 'toArabic' ? 'toLatin' : 'toArabic';
  input.value = prev;
  swapped.value = !swapped.value;
}

function insertKey(ch: string) {
  const el = inputRef.value;
  if (!el) {
    input.value += ch;
    return;
  }
  const start = el.selectionStart ?? input.value.length;
  const end = el.selectionEnd ?? input.value.length;
  input.value = input.value.slice(0, start) + ch + input.value.slice(end);
  nextTick(() => {
    el.focus();
    el.setSelectionRange(start + ch.length, start + ch.length);
  });
}

async function copyOutput() {
  try {
    await navigator.clipboard.writeText(output.value);
    showToast(props.locale === 'fa' ? 'نتیجه کپی شد' : 'Output copied');
  } catch {}
}

onMounted(() => {
  try {
    const params = new URLSearchParams(window.location.search);
    const text = params.get('text');
    if (text && text.trim()) {
      input.value = text.trim();
      mode.value = /[\u0600-\u06FF]/.test(text) ? 'toLatin' : 'toArabic';
    } else if (inputRef.value && inputRef.value.value !== input.value) {
      input.value = inputRef.value.value;
    }
  } catch {}
});
</script>

<template>
  <div class="converter-box">
    <div class="converter-bar" role="group" :aria-label="props.locale === 'fa' ? 'جهت تبدیل خط' : 'Conversion direction'">
      <button
        type="button"
        class="conv-btn"
        :class="{ 'is-active': mode === 'toArabic' }"
        :aria-pressed="mode === 'toArabic'"
        @click="mode = 'toArabic'"
      >
        {{ props.locale === 'fa' ? 'لاتین به فارسی-عربی' : 'Latin to Perso-Arabic' }}
      </button>
      <button type="button" class="conv-btn" @click="swap">
        <svg :class="{ 'is-rotated': swapped }" class="conv-btn__swap-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10h14l-4-4" /><path d="M17 14H3l4 4" /></svg>
        {{ props.locale === 'fa' ? 'جابه‌جایی' : 'Swap' }}
      </button>
      <button
        type="button"
        class="conv-btn"
        :class="{ 'is-active': mode === 'toLatin' }"
        :aria-pressed="mode === 'toLatin'"
        @click="mode = 'toLatin'"
      >
        {{ props.locale === 'fa' ? 'فارسی-عربی به لاتین' : 'Perso-Arabic to Latin' }}
      </button>
    </div>

    <div v-if="mode === 'toArabic'" class="tk-keys" role="group" :aria-label="props.locale === 'fa' ? 'درج حروف خاص ترکمنی' : 'Insert Turkmen letters'">
      <button v-for="ch in TURKMEN_SPECIAL_KEYS" :key="ch" type="button" class="tk-key" @click="insertKey(ch)">
        {{ ch }}
      </button>
    </div>

    <div class="converter-panes">
      <div class="pane">
        <div class="pane__head">
          <label :for="inputId">{{ mode === 'toArabic' ? (props.locale === 'fa' ? 'متن لاتین ترکمنی' : 'Turkmen Latin text') : (props.locale === 'fa' ? 'متن فارسی-عربی ترکمنی' : 'Perso-Arabic Turkmen text') }}</label>
          <span class="tnum" style="font-size: 0.78rem; font-weight: 500;">
            {{ wordCount }} {{ props.locale === 'fa' ? 'واژه' : 'words' }} / {{ charCount }}
          </span>
        </div>
        <textarea :id="inputId" ref="inputRef" v-model="input" rows="4" :dir="mode === 'toArabic' ? 'ltr' : 'rtl'" />
      </div>
      <div class="pane">
        <div class="pane__head">
          <label :for="outputId">{{ mode === 'toArabic' ? (props.locale === 'fa' ? 'خروجی فارسی-عربی' : 'Perso-Arabic output') : (props.locale === 'fa' ? 'خروجی لاتین' : 'Latin output') }}</label>
        </div>
        <textarea :id="outputId" :value="output" rows="4" readonly :dir="mode === 'toArabic' ? 'rtl' : 'ltr'" />
      </div>
    </div>

    <div class="converter-actions">
      <button type="button" class="conv-copy" @click="copyOutput">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
        {{ props.locale === 'fa' ? 'کپی نتیجه' : 'Copy output' }}
      </button>
      <button type="button" class="action-btn action-btn--compact" @click="input = ''">
        {{ props.locale === 'fa' ? 'پاک کردن' : 'Clear' }}
      </button>
      <a
        v-if="canSearch"
        class="action-btn action-btn--compact"
        :href="`${prefix}/?q=${encodeURIComponent(input.trim())}`"
      >
        {{ props.locale === 'fa' ? 'جستجو در فرهنگ' : 'Look up in dictionary' }}
      </a>
    </div>

    <div class="conv-examples">
      <span>{{ props.locale === 'fa' ? 'نمونه‌ها:' : 'Examples:' }}</span>
      <button
        v-for="ex in examples"
        :key="ex"
        type="button"
        class="conv-chip"
        dir="ltr"
        @click="mode = 'toArabic'; input = ex"
      >
        {{ ex }}
      </button>
    </div>
  </div>
</template>
