export type UsageEvent = 'access' | 'video';

interface LocalUsageStats {
  accessCount: number;
  videoCount: number;
  lastUpdated: string;
}

const STORAGE_KEY = 'timeline-visualizer-usage';

function updateLocalFallback(event: UsageEvent): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const current: LocalUsageStats = raw
      ? (JSON.parse(raw) as LocalUsageStats)
      : { accessCount: 0, videoCount: 0, lastUpdated: '' };
    if (event === 'access') current.accessCount += 1;
    if (event === 'video') current.videoCount += 1;
    current.lastUpdated = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors (private mode, quota, etc.)
  }
}

/**
 * Records a web access or completed video export event to `log.txt` via the
 * Vite server endpoint (`/api/log`). Falls back silently on static hosting.
 */
export async function recordUsageEvent(event: UsageEvent): Promise<void> {
  updateLocalFallback(event);

  try {
    await fetch('/api/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event }),
      keepalive: true,
    });
  } catch {
    // Static hosts (e.g. GitHub Pages) have no /api/log backend; ignore cleanly
  }
}
