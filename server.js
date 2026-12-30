// 大林薯光案場 3D 視覺化本機伺服器（零外部依賴，支援 /api/sync 即時同步三套樂農系統與 SEPV 追日系統）
const http = require('http');
const fs = require('fs');
const path = require('path');
const { syncAllSensors } = require('./scripts/sync_sensors');
const { syncSepvTrackers } = require('./scripts/sync_sepv');

const PORT = Number(process.env.PORT || 3456);
const ROOT = __dirname;
let activeSyncPromise = null;
let activeSepvPromise = null;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function resolveSafePath(urlPath) {
  const cleanPath = decodeURIComponent(urlPath.split('?')[0]);
  const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const full = path.resolve(ROOT, rel);
  if (!full.startsWith(ROOT)) return null;
  // 禁止外部直接透過 HTTP 讀取 .env 或 .git
  const relLower = rel.toLowerCase();
  if (relLower === '.env' || relLower.startsWith('.env.') || relLower.startsWith('.git')) {
    return null;
  }
  return full;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const pathname = (req.url || '/').split('?')[0];

  // 本機伺服器能力偵測（供前端判斷是否可觸發後端即時同步）
  if (req.method === 'GET' && pathname === '/api/capabilities') {
    return sendJson(res, 200, { liveSync: true, sepvLiveSync: true, pyranometerLiveSync: true });
  }

  // 一鍵即時同步三套 Webduino 系統 + SEPV 追日監控系統
  if (req.method === 'POST' && pathname === '/api/sync') {
    try {
      if (!activeSyncPromise) {
        activeSyncPromise = (async () => {
          const [sensorRes, sepvRes] = await Promise.allSettled([
            syncAllSensors(),
            syncSepvTrackers()
          ]);
          const sensorOk = sensorRes.status === 'fulfilled';
          const sepvOk = sepvRes.status === 'fulfilled';
          if (!sensorOk && !sepvOk) {
            throw new Error(`樂農(${sensorRes.reason?.message}) / SEPV(${sepvRes.reason?.message})`);
          }
          const out = sensorOk ? { ...sensorRes.value } : { ok: true, report: {} };
          out.report = {
            ...(out.report || {}),
            sepv: sepvOk
              ? { ok: true, count: sepvRes.value.activeTrackerCount, capturedAt: sepvRes.value.capturedAt }
              : { ok: false, error: sepvRes.reason?.message || String(sepvRes.reason) }
          };
          if (sepvOk) {
            out.trackers = sepvRes.value.data;
          }
          return out;
        })().finally(() => {
          activeSyncPromise = null;
        });
      }
      const result = await activeSyncPromise;
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  // 單獨即時同步 SEPV 追日監控（大林 154 座追日器角度）
  if (req.method === 'POST' && pathname === '/api/sync-trackers') {
    try {
      if (!activeSepvPromise) {
        activeSepvPromise = syncSepvTrackers().finally(() => {
          activeSepvPromise = null;
        });
      }
      const result = await activeSepvPromise;
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message || String(err) });
    }
  }

  const filePath = resolveSafePath(req.url || '/');
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`大林薯光案場 3D 監控系統已啟動（含即時同步 API）：http://127.0.0.1:${PORT}`);
});
