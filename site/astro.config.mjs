import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { archimaidLanguage, articleCodeTransformer } from './src/lib/articleCode.ts';

export default defineConfig({
  site: 'https://archimaid.org',
  trailingSlash: 'ignore',
  integrations: [sitemap()],
  markdown: {
    shikiConfig: {
      langs: [archimaidLanguage],
      transformers: [articleCodeTransformer],
    },
  },
});
