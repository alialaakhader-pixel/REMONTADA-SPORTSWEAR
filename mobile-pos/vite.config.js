import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// TabletPos.tsx lives at repo root (src/pos), so bare imports resolve against
// root node_modules which doesn't exist in CI — pin them to mobile-pos.
const local = (m) => path.resolve(here, 'node_modules', m);

export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', emptyOutDir: true },
  resolve: {
    alias: {
      'lucide-react': local('lucide-react'),
      '@capacitor/share': local('@capacitor/share'),
      '@capacitor/filesystem': local('@capacitor/filesystem'),
    },
  },
});
