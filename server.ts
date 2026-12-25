import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

type CachedTile = {
  body: Buffer;
  contentType: string;
  timestamp: number;
};

const TILE_CACHE_MAX = 400;
const TILE_CACHE_TTL_MS = 1000 * 60 * 60 * 2; // 2 hours
const tileCache = new Map<string, CachedTile>();

function setCachedTile(key: string, tile: CachedTile): void {
  if (tileCache.size >= TILE_CACHE_MAX) {
    const oldestKey = tileCache.keys().next().value;
    if (oldestKey) tileCache.delete(oldestKey);
  }
  tileCache.set(key, tile);
}

function getCachedTile(key: string): CachedTile | null {
  const entry = tileCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > TILE_CACHE_TTL_MS) {
    tileCache.delete(key);
    return null;
  }
  return entry;
}

function parseTileParam(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) ? num : null;
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  // Digital Asset Links for Android TWA (PWABuilder fullscreen verification)
  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const candidates = [
      path.resolve(__dirname, 'public', '.well-known', 'assetlinks.json'),
      path.resolve(__dirname, 'dist', '.well-known', 'assetlinks.json'),
    ];
    const filePath = candidates.find((p) => fs.existsSync(p));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (filePath) {
      res.sendFile(filePath);
      return;
    }
    res.json([]);
  });

  // Dynamic Web App Manifest for MpapCam
  app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.json({
      id: '/',
      name: 'MpapCam',
      short_name: 'MpapCam',
      description:
        'Kamera GPS lapangan profesional dengan verifikasi EXIF GPS asli dan pengukuran luas lahan poligon real-time.',
      start_url: '/',
      scope: '/',
      display: 'fullscreen',
      display_override: ['fullscreen', 'standalone'],
      orientation: 'portrait',
      theme_color: '#090B0E',
      background_color: '#090B0E',
      lang: 'id-ID',
      categories: ['photo', 'utilities', 'navigation'],
      icons: [
        {
          src: '/pwa-192x192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: '/pwa-maskable-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    });
  });

  // CORS-safe tile proxy for OpenStreetMap & Esri Satellite
  app.get('/api/tile', async (req: Request, res: Response) => {
    const provider = req.query.provider;
    const z = parseTileParam(req.query.z);
    const x = parseTileParam(req.query.x);
    const y = parseTileParam(req.query.y);

    if (
      (provider !== 'osm' && provider !== 'esri') ||
      z === null ||
      x === null ||
      y === null ||
      z < 0 ||
      z > 19
    ) {
      res.status(400).json({ error: 'Parameter tile tidak valid.' });
      return;
    }

    const maxIndex = 2 ** z;
    if (x < 0 || x >= maxIndex || y < 0 || y >= maxIndex) {
      res.status(400).json({ error: 'Indeks tile di luar jangkauan.' });
      return;
    }

    const cacheKey = `${provider}/${z}/${x}/${y}`;
    const cached = getCachedTile(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=7200');
      res.send(cached.body);
      return;
    }

    const targetUrl =
      provider === 'esri'
        ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
        : `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    try {
      const upstream = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'MpapCam/1.0 (Sumedang 2026; +https://mpapcam.local)',
          Accept: 'image/png,image/jpeg,image/*,*/*;q=0.8',
        },
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        res.status(502).json({ error: 'Gagal mengambil tile peta dari sumber.' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) {
        res.status(502).json({ error: 'Respons sumber bukan gambar peta.' });
        return;
      }

      const arrayBuffer = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      setCachedTile(cacheKey, {
        body: buffer,
        contentType,
        timestamp: Date.now(),
      });

      res.setHeader('Content-Type', contentType);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=7200');
      res.send(buffer);
    } catch {
      clearTimeout(timeout);
      res.status(504).json({ error: 'Koneksi ke server peta terputus.' });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MpapCam server aktif di http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  process.exit(1);
});
