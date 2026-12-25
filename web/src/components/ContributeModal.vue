<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { ContributeMode, ContributeTargetWord } from '../lib/contribute';
import ContributeForm from './ContributeForm.vue';

const props = defineProps<{
  locale: 'fa' | 'en';
  open: boolean;
  mode: ContributeMode;
  word: ContributeTargetWord | null;
  initialQuery: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const isFa = computed(() => props.locale === 'fa');
const closeBtnRef = ref<HTMLButtonElement | null>(null);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      nextTick(() => closeBtnRef.value?.focus());
    }
  },
);
</script>

<template>
  <div
    v-if="open"
    class="cmodal-backdrop"
    role="dialog"
    aria-modal="true"
    :aria-label="
      mode === 'report'
        ? (isFa ? 'گزارش یا اصلاح واژه' : 'Report or edit word')
        : (isFa ? 'پیشنهاد واژه جدید' : 'Suggest a new word')
    "
    @click.self="emit('close')"
  >
    <div class="cmodal-sheet">
      <header class="cmodal-head">
        <div class="cmodal-head__titles">
          <h2 class="cmodal-title">
            {{
              mode === 'report' && word
                ? (isFa ? `گزارش دربارهٔ «${word.tk}»` : `Report “${word.tk}”`)
                : (isFa ? 'مشارکت در فرهنگ توپراق' : 'Contribute to Topragh')
            }}
          </h2>
          <p class="cmodal-sub">
            {{
              isFa
                ? 'پیشنهاد شما بدون نیاز به اکانت گیت‌هاب مستقیم برای بازبینی ثبت می‌شود.'
                : 'No GitHub account needed — submitted straight to our review queue.'
            }}
          </p>
        </div>
        <button
          ref="closeBtnRef"
          type="button"
          class="cmodal-close"
          :aria-label="isFa ? 'بستن پنجره' : 'Close dialog'"
          @click="emit('close')"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </header>
      <div class="cmodal-body">
        <ContributeForm
          :locale="locale"
          :initial-mode="mode"
          :initial-word="word"
          :initial-query="initialQuery"
          compact
          @close="emit('close')"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.cmodal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  padding: 1rem;
  background: rgb(11 20 18 / 0.56);
  backdrop-filter: blur(6px);
  animation: cmodal-fade 160ms var(--ease-out);
}

.cmodal-sheet {
  width: min(100%, 40rem);
  max-height: min(92dvh, 48rem);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background: var(--color-bg-elevated);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-float);
  overflow: hidden;
  animation: cmodal-rise 200ms var(--ease-out);
}

.cmodal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 1.05rem 1.25rem;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-bg-elevated);
}

.cmodal-head__titles {
  display: grid;
  gap: 0.15rem;
}

.cmodal-title {
  margin: 0;
  font-size: 1.12rem;
  font-weight: 800;
  color: var(--color-text);
}

.cmodal-sub {
  margin: 0;
  font-size: 0.84rem;
  color: var(--color-text-muted);
}

.cmodal-close {
  width: 2.35rem;
  height: 2.35rem;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  color: var(--color-text);
  cursor: pointer;
}

.cmodal-close:hover {
  background: var(--color-surface-hover);
}

.cmodal-body {
  overflow-y: auto;
  padding: 1.15rem 1.25rem 1.35rem;
}

@keyframes cmodal-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes cmodal-rise {
  from { opacity: 0; transform: translateY(10px) scale(0.985); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (max-width: 640px) {
  .cmodal-backdrop {
    align-items: end;
    padding: 0;
  }

  .cmodal-sheet {
    width: 100%;
    max-height: 92dvh;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    border-bottom: 0;
  }
}
</style>
