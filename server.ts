import express from 'express';
import http from 'http';
import net from 'net';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createPreviewApiRouter } from './server/previewApiRouter.ts';

const PORT = Number(process.env.PORT || 3000);
const FASTAPI_HOST = '127.0.0.1';
const FASTAPI_PORT = 8001;

function isFastApiRunning(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: FASTAPI_HOST, port: FASTAPI_PORT });
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(250);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));
  });
}

async function startServer() {
  const app = express();
  const previewRouter = createPreviewApiRouter();

  // Forward /api requests to local FastAPI (port 8001) when running; otherwise serve previewApiRouter
  app.use('/api', async (req, res, next) => {
    const fastApiUp = await isFastApiRunning();
    if (!fastApiUp) {
      next();
      return;
    }

    const proxyReq = http.request(
      {
        hostname: FASTAPI_HOST,
        port: FASTAPI_PORT,
        path: `/api${req.url}`,
        method: req.method,
        headers: {
          ...req.headers,
          host: `${FASTAPI_HOST}:${FASTAPI_PORT}`,
        },
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res, { end: true });
      }
    );

    proxyReq.on('error', () => next());
    req.pipe(proxyReq, { end: true });
  });

  app.use(express.json({ limit: '10mb' }));
  app.use('/api/v1', previewRouter);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
