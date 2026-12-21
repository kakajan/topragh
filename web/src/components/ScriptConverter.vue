<script setup lang="ts">
import { computed, ref } from 'vue';
import { latinToPersoArabic, persoArabicToLatin } from '../lib/turkmenScript';

const props = defineProps<{ locale: 'fa' | 'en' }>();

const mode = ref<'toArabic' | 'toLatin'>('toArabic');
const input = ref('Salam, meniň adym Toprak. Mekdep, çörek, deňiz we jem.');
const copied = ref(false);

const output = computed(() =>
  mode.value === 'toArabic'
    ? latinToPersoArabic(input.value)
    : persoArabicToLatin(input.value),
);

const examples = [
  'Salam, nähili ýagdaýlaryňyz?',
  'Mekdep, çörek, jem, deňiz, toprak',
  'Türkmenistan we Türkmen-sähra',
];

function swap() {
  const prev = output.value;
  mode.value = mode.value === 'toArabic' ? 'toLatin' : 'toArabic';
  input.value = prev;
}

async function copyOutput() {
  try {
    await navigator.clipboard.writeText(output.value);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1800);
  } catch {}
}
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
        {{ props.locale === 'fa' ? 'لاتین → فارسی-عربی' : 'Latin → Perso-Arabic' }}
      </button>
      <button type="button" class="conv-btn" @click="swap">
        ⇄ {{ props.locale === 'fa' ? 'جابه‌جایی' : 'Swap' }}
      </button>
      <button
        type="button"
        class="conv-btn"
        :class="{ 'is-active': mode === 'toLatin' }"
        :aria-pressed="mode === 'toLatin'"
        @click="mode = 'toLatin'"
      >
        {{ props.locale === 'fa' ? 'فارسی-عربی → لاتین' : 'Perso-Arabic → Latin' }}
      </button>
    </div>

    <div class="converter-panes">
      <label class="pane">
        <span>{{ mode === 'toArabic' ? (props.locale === 'fa' ? 'متن لاتین ترکمنی' : 'Turkmen Latin text') : (props.locale === 'fa' ? 'متن فارسی-عربی ترکمنی' : 'Perso-Arabic Turkmen text') }}</span>
        <textarea
          v-model="input"
          rows="4"
          :dir="mode === 'toArabic' ? 'ltr' : 'rtl'"
        />
      </label>
      <label class="pane">
        <span>{{ mode === 'toArabic' ? (props.locale === 'fa' ? 'خروجی فارسی-عربی' : 'Perso-Arabic output') : (props.locale === 'fa' ? 'خروجی لاتین' : 'Latin output') }}</span>
        <textarea
          :value="output"
          rows="4"
          readonly
          :dir="mode === 'toArabic' ? 'rtl' : 'ltr'"
        />
      </label>
    </div>

    <div class="converter-actions">
      <button type="button" class="conv-copy" @click="copyOutput">
        {{ copied ? (props.locale === 'fa' ? 'کپی شد ✓' : 'Copied ✓') : (props.locale === 'fa' ? 'کپی نتیجه' : 'Copy output') }}
      </button>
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
  </div>
</template>
