import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/kpi/',
  plugins: [react()],
  server: { port: 5330, strictPort: true, proxy: { '/kpi/api': 'http://localhost:5230' } },
  build: { outDir: '../STI.Kpi.Api/wwwroot', emptyOutDir: true },
});
