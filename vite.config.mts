import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { version } from './package.json';

process.env.VITE_APP_VERSION = version; // shown in Settings > About

export default defineConfig({
    plugins: [react()],
    base: './', // the built app opens index.html as a file
    server: { port: 5180 },
    build: { chunkSizeWarningLimit: 1500 },
});
