import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { ROUTES, SITE } from './src/content/routes.ts';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Swap one attribute or element in the built page; fail the build if index.html no longer has it. */
function swap(html: string, find: RegExp, value: string) {
  if (!find.test(html)) throw new Error(`routes: ${find} not found in index.html`);
  return html.replace(find, (_, before: string, after: string) => before + escape(value) + after);
}

/**
 * GitHub Pages serves files, so each page link needs one: `/projects` is `projects.html`
 * (and `projects/index.html` for `/projects/`), a copy of index.html with that page's title,
 * description and link-preview tags. Any other address gets 404.html, which opens the world.
 */
function pages(): Plugin {
  return {
    name: 'portfolio-pages',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const index = bundle['index.html'];
        if (index?.type !== 'asset') throw new Error('routes: index.html missing from the build');
        const base = String(index.source);
        const emit = (fileName: string, source: string) => this.emitFile({ type: 'asset', fileName, source });
        for (const r of ROUTES) {
          let html = swap(base, /(<title>)[^<]*(<\/title>)/, r.title);
          html = swap(html, /(<link rel="canonical" href=")[^"]*(")/, SITE + r.path);
          html = swap(html, /(<meta property="og:url" content=")[^"]*(")/, SITE + r.path);
          html = swap(html, /(<meta property="og:title" content=")[^"]*(")/, r.title);
          html = swap(html, /(<meta name="twitter:title" content=")[^"]*(")/, r.title);
          html = swap(html, /(<meta name="description" content=")[^"]*(")/, r.description);
          html = swap(html, /(<meta property="og:description" content=")[^"]*(")/, r.description);
          html = swap(html, /(<meta name="twitter:description" content=")[^"]*(")/, r.description);
          emit(`${r.path.slice(1)}.html`, html);
          emit(`${r.path.slice(1)}/index.html`, html);
        }
        emit('404.html', base.replace('<head>', '<head>\n    <meta name="robots" content="noindex" />'));
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), pages()],
  build: {
    // three.js alone is ~700 kB minified; it now loads separately and is cached on its own.
    chunkSizeWarningLimit: 800,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\/](react|react-dom|scheduler)[\/]/, priority: 3 },
            { name: 'three', test: /node_modules[\/]three[\/]/, priority: 2 },
            { name: 'r3f', test: /node_modules[\/](@react-three|three-stdlib|camera-controls|zustand|suspend-react|its-fine)/, priority: 1 },
          ],
        },
      },
    },
  },
});
