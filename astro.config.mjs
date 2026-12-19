import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://tizipaihang2027.click',
  trailingSlash: 'always',
  output: 'static',
  build: {
    format: 'directory',
  },
  integrations: [
    sitemap({
      filter: (page) => {
        const pathname = new URL(page).pathname;
        if (pathname === '/search/' || pathname === '/404/' || pathname === '/404.html') {
          return false;
        }
        return true;
      },
      serialize(item) {
        // Real verified baseline timestamp for TASK 01 launch pages (no dynamic build-time inflation)
        item.lastmod = '2026-12-19T05:30:00.000Z';
        return item;
      },
    }),
  ],
});
