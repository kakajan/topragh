// @ts-check
import { defineConfig } from 'astro/config';
import vue from '@astrojs/vue';

// https://astro.build/config
export default defineConfig({
  site: 'https://topragh.ir',
  // The production server redirects directory URLs to this form. Keeping the
  // generated links in the same form prevents slash/non-slash duplicates.
  trailingSlash: 'always',
  output: 'static',
  integrations: [vue()],
  i18n: {
    defaultLocale: 'fa',
    locales: ['fa', 'en'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
});
