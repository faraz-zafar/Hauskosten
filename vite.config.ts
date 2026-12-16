import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `--mode file` baut eine einzige HTML-Datei, die per Doppelklick (file://) funktioniert.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'file' ? [viteSingleFile()] : [])],
  base: './',
  build: mode === 'file' ? { outDir: 'dist-file', chunkSizeWarningLimit: 5000 } : {},
  test: { environment: 'node' },
} as any));
