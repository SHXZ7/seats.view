import { defineConfig } from 'vite';
/* The public address of the site, used for the picture shown when a link is
   shared (WhatsApp and others only accept a full address). Netlify, Vercel and
   Cloudflare Pages are detected while they build. Anywhere else, type it here,
   for example 'https://example.com/', and build again. */
const MY_ADDRESS = '';

function siteUrl(env) {
  const found = MY_ADDRESS || env.SITE_URL
    || (env.NETLIFY && env.URL)
    || (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`)
    || env.CF_PAGES_URL || '';
  // empty means "not known yet": the picture is then addressed from the site's root
  return found ? found.replace(/\/*$/, '/') : '/';
}

const shareCard = () => ({
  name: 'share-card-address',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html.replaceAll('%SITE_URL%', siteUrl(process.env))
  },
  buildStart() {
    if (siteUrl(process.env) === '/') {
      this.info('No site address set: link previews need one (see MY_ADDRESS in vite.config.js).');
    }
  }
});

export default defineConfig({
  // relative paths, so the build also works from a sub-folder such as GitHub Pages
  base: './',
  plugins: [shareCard()],
  server: { port: 5174, strictPort: true },
  build: {
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      input: { home: 'index.html', stadium: 'stadium.html', stats: 'stats.html' },
      output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three/ }] } }
    }
  }
});
