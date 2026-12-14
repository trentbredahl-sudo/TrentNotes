import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  // Relative paths, so the build works under https://<user>.github.io/TrentNotesApp/.
  base: './',
  plugins: [svelte()],
  server: { host: true },
  test: { include: ['tests/**/*.test.ts'] },
});
