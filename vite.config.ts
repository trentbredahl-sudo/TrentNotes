import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  // Relative paths, so the build works under https://<user>.github.io/TrentNotesApp/.
  base: './',
  plugins: [svelte()],
  // TipTap and ProseMirror go in their own file so no single file passes 500 kB.
  // Both files are still loaded up front (named in index.html), so sw.js caches them for offline.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'editor', test: /node_modules[\\/](@tiptap|prosemirror-|orderedmap|rope-sequence|w3c-keyname|linkifyjs)/ }],
        },
      },
    },
  },
  server: { host: true },
  test: { include: ['tests/**/*.test.ts'] },
});
