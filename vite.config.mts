import react from '@vitejs/plugin-react';
import autoprefixer from 'autoprefixer';
import tailwindcss from 'tailwindcss';
import { defineConfig } from 'vite';
import { version } from './package.json';

process.env.VITE_APP_VERSION = version; // shown in Settings > About

export default defineConfig({
    plugins: [react()],
    css: { postcss: { plugins: [tailwindcss(), autoprefixer()] } },
    base: './', // the built app opens index.html as a file
    server: { port: 5180 },
    build: { chunkSizeWarningLimit: 1500 },
});
