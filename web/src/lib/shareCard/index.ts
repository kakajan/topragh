import type { ShareWordPayload } from './types';

export * from './types';
export * from './themes';
export * from './renderer';
export * from './shareActions';

export function openShareCardStudio(word: ShareWordPayload): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('topragh:open-share-card', { detail: word }));
}
