import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';

interface UsageCounters {
  accessCount: number;
  videoCount: number;
  lastUpdated: string;
}

const LOG_FILE = path.resolve(__dirname, 'log.txt');

function readLogCounters(): UsageCounters {
  try {
    if (!fs.existsSync(LOG_FILE)) {
      return { accessCount: 0, videoCount: 0, lastUpdated: '-' };
    }
    const content = fs.readFileSync(LOG_FILE, 'utf8');
    const accessMatch = content.match(/^access_count:\s*(\d+)/m);
    const videoMatch = content.match(/^video_processed_count:\s*(\d+)/m);
    const updatedMatch = content.match(/^last_updated:\s*(.+)/m);
    return {
      accessCount: accessMatch ? Number(accessMatch[1]) : 0,
      videoCount: videoMatch ? Number(videoMatch[1]) : 0,
      lastUpdated: updatedMatch ? updatedMatch[1].trim() : '-',
    };
  } catch {
    return { accessCount: 0, videoCount: 0, lastUpdated: '-' };
  }
}

function writeLogCounters(counters: UsageCounters): void {
  const text = [
    `access_count: ${counters.accessCount}`,
    `video_processed_count: ${counters.videoCount}`,
    `last_updated: ${counters.lastUpdated}`,
    '',
  ].join('\n');
  fs.writeFileSync(LOG_FILE, text, 'utf8');
}

function handleLogRequest(req: IncomingMessage, res: ServerResponse): void {
  if (req.method === 'GET') {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(readLogCounters()));
    return;
  }

  if (req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}') as { event?: string };
        const counters = readLogCounters();
        if (parsed.event === 'access') {
          counters.accessCount += 1;
        } else if (parsed.event === 'video') {
          counters.videoCount += 1;
        } else {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Invalid event' }));
          return;
        }
        counters.lastUpdated = new Date().toISOString();
        writeLogCounters(counters);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(counters));
      } catch {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  res.statusCode = 405;
  res.end('Method Not Allowed');
}

function usageLogPlugin(): Plugin {
  const attachMiddleware = (middlewares: {
    use: (path: string, handler: (req: IncomingMessage, res: ServerResponse) => void) => void;
  }) => {
    middlewares.use('/api/log', handleLogRequest);
  };

  return {
    name: 'timeline-usage-log',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [usageLogPlugin()],
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks: {
          maplibre: ['maplibre-gl'],
          muxer: ['mp4-muxer'],
        },
      },
    },
  },
});
