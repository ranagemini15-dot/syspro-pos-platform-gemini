import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function resolveAppVersion(): string {
  const fromEnv = (process.env.VITE_APP_VERSION ?? '').trim().replace(/^v/i, '');
  if (fromEnv) return fromEnv;
  try {
    const versionFile = path.resolve(__dirname, '../VERSION');
    const raw = fs.readFileSync(versionFile, 'utf8').trim().replace(/^v/i, '');
    if (raw) return raw;
  } catch {
    // fallback ke package.json
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
      version?: string;
    };
    if (pkg.version) return pkg.version.trim().replace(/^v/i, '');
  } catch {
    // ignore
  }
  return '2.9.0';
}

const APP_VERSION = resolveAppVersion();
const BUILD_TIME_WIB = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
}).format(new Date());

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __BUILD_TIME__: JSON.stringify(BUILD_TIME_WIB),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-query': ['@tanstack/react-query', 'zustand'],
          'vendor-icons': ['lucide-react'],
          'vendor-qr': ['qrcode.react'],
        },
      },
    },
  },
  server: {
    port: 5173,
    // Listen di semua interface (0.0.0.0) agar bisa diakses dari PC/HP lain di jaringan (LAN)
    host: true,
    strictPort: true,
    // Izinkan akses via domain tunnel (Cloudflare Tunnel / ngrok / Tailscale)
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/uploads': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:8080',
        ws: true,
      },
    },
  },
});
