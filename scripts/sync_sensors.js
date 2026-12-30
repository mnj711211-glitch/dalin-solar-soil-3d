// 大林薯光案場 — 多系統感測數據自動同步引擎（零外部依賴，適用 Node.js 22+ / 24+）
// 支援同步：
//   1. 樂農主系統 (agric-dashboard.webduino.io) -> 5 大土壤監測點位 (B2, C12, D7, E12, F2)
//   2. 樂農小主機 Pro tb2951 (B1 氣象站：tb3229, tb3230, tb3231)
//   3. 樂農小主機 Pro tb2952 (對照組土壤 tb3035/tb2666 + 對照組光度 tb3228)
//   4. SunEdge PV 工程模式 (pm.sepv.com.tw/solarv8, hid=289) -> 日照計日射量 (W/m2)
// 帳密來源：優先讀取環境變數 (GitHub Actions Secrets)，本機執行時自動讀取 .env（不進入 Git）

const fs = require('fs');
const path = require('path');
const { fetchPmSepvPyranometer } = require('./sync_pyranometer');

const ROOT_DIR = path.resolve(__dirname, '..');
const SENSORS_FILE = path.join(ROOT_DIR, 'data', 'sensors.json');
const ENV_FILE = path.join(ROOT_DIR, '.env');
const AGRIKIT_CLIENT_ID = '2fe51c3e942b7103a1f89a1396b11cb1';

function loadEnv() {
  const cfg = { ...process.env };
  if (fs.existsSync(ENV_FILE)) {
    const raw = fs.readFileSync(ENV_FILE, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      if (!cfg[key]) cfg[key] = val;
    }
  }
  return cfg;
}

// 將 UTC Date / ms 轉為台灣標準時間 (UTC+8) 字串 YYYY-MM-DD HH:mm:ss
function formatTaiwanTime(input) {
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const tw = new Date(d.getTime() + 8 * 3600 * 1000);
  const yyyy = tw.getUTCFullYear();
  const mm = String(tw.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(tw.getUTCDate()).padStart(2, '0');
  const hh = String(tw.getUTCHours()).padStart(2, '0');
  const mi = String(tw.getUTCMinutes()).padStart(2, '0');
  const ss = String(tw.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

function roundNum(v, digits = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

// 1. 撈取樂農主系統 (agric-dashboard.webduino.io) 田區即時設備資料
async function fetchAgrikitDevices(cfg) {
  const email = cfg.AGRIKIT_EMAIL;
  const password = cfg.AGRIKIT_PASSWORD;
  const fieldId = cfg.AGRIKIT_FIELD_ID || '1529';
  if (!email || !password) {
    throw new Error('缺少 AGRIKIT_EMAIL 或 AGRIKIT_PASSWORD 環境變數');
  }

  const jar = new Map();
  const absorbCookies = (res) => {
    const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of list) {
      const [pair] = c.split(';');
      const eq = pair.indexOf('=');
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  };
  const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');

  const loginRes = await fetch('https://account.webduino.io/api/v1/auth/local/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password,
      client_id: AGRIKIT_CLIENT_ID,
      grant_type: 'authorization_code',
      response_type: 'code',
      redirect_uri: 'https://agric-dashboard.webduino.io'
    })
  });
  absorbCookies(loginRes);
  if (!loginRes.ok) {
    throw new Error(`Webduino 帳號登入失敗 (HTTP ${loginRes.status})`);
  }
  const loginJson = await loginRes.json();
  let nextUrl = loginJson?.data?.location;
  if (!nextUrl) {
    throw new Error('Webduino OAuth 未回傳重導向位址，請確認帳號密碼是否正確');
  }

  for (let i = 0; i < 6 && nextUrl; i++) {
    const r = await fetch(nextUrl, { redirect: 'manual', headers: { Cookie: cookieHeader() } });
    absorbCookies(r);
    const loc = r.headers.get('location');
    if (!loc) break;
    nextUrl = loc.startsWith('http') ? loc : new URL(loc, nextUrl).toString();
  }

  const accessToken = jar.get('agri_access_token');
  if (!accessToken) {
    throw new Error('未取得 agri_access_token');
  }

  const dataRes = await fetch(`https://agric-dashboard.webduino.io/api/fields/${fieldId}/deviceData`, {
    headers: { Authorization: accessToken, Cookie: cookieHeader() }
  });
  if (!dataRes.ok) {
    throw new Error(`讀取田區設備資料失敗 (HTTP ${dataRes.status})`);
  }

  const list = await dataRes.json();
  if (!Array.isArray(list)) {
    throw new Error('樂農系統回傳格式非陣列');
  }

  // 解析每一筆感測器資料（以 ssid 建立索引）
  const bySsid = new Map();
  for (const item of list) {
    if (!item || !item.ssid) continue;
    // data 範例: "tb3221 0,32.7,24.1,0.19,0,info,M514"
    const rawStr = String(item.data || '');
    const parts = rawStr.trim().split(/\s+/);
    const nums = (parts[1] || '').split(',');
    const temp = roundNum(nums[1], 1);
    const moisture = roundNum(nums[2], 1);
    const ec = roundNum(nums[3], 2);
    bySsid.set(item.ssid, {
      ssid: item.ssid,
      name: item.name,
      deviceId: item.deviceId,
      online: Boolean(item.online),
      temp,
      moisture,
      ec,
      updatedAt: item.dataCreateTime ? formatTaiwanTime(item.dataCreateTime) : ''
    });
  }
  return bySsid;
}

// 2. 撈取樂農小主機 Pro (agri.webduino.cc/<id>) WebSocket initialData 即時狀態
async function fetchProGatewayState(baseUrl, username, password) {
  if (!baseUrl) throw new Error('缺少小主機 Pro 網址');
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const loginRes = await fetch(`${cleanBase}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: username || 'admin', password: password || '' })
  });
  if (!loginRes.ok) {
    throw new Error(`小主機 Pro 登入失敗 (${cleanBase}, HTTP ${loginRes.status})`);
  }
  const cookies = (loginRes.headers.getSetCookie ? loginRes.headers.getSetCookie() : [])
    .map(c => c.split(';')[0])
    .join('; ');
  if (!cookies) {
    throw new Error(`小主機 Pro 未回傳 Session Cookie (${cleanBase})`);
  }

  const wsUrl = cleanBase.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:') + '/ws';
  const payload = await new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl, { headers: { Cookie: cookies } });
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error(`小主機 Pro WebSocket 逾時 (${cleanBase})`));
    }, 10000);

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'initialData' && msg.payload) {
          clearTimeout(timer);
          ws.close();
          resolve(msg.payload);
        }
      } catch {}
    });
    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`小主機 Pro WebSocket 連線錯誤 (${err.message || err.type})`));
    });
  });

  return payload.state || {};
}

// 3. 主同步流程：合併多套系統最新數值並更新 data/sensors.json
async function syncAllSensors() {
  const cfg = loadEnv();
  const current = JSON.parse(fs.readFileSync(SENSORS_FILE, 'utf8'));
  const report = {
    agrikit: { ok: false, updated: 0, error: null },
    b1Pro: { ok: false, updated: 0, error: null },
    ctrlPro: { ok: false, updated: 0, error: null },
    pyranometer: { ok: false, irradianceWm2: null, updatedAt: null, error: null }
  };

  const b1Base = cfg.B1_PRO_BASE_URL || 'https://agri.webduino.cc/QNJYgbxK';
  const ctrlBase = cfg.CTRL_PRO_BASE_URL || 'https://agri.webduino.cc/VNyvRyXW';
  const hasPmSepvCreds = Boolean(cfg.PM_SEPV_USERNAME && cfg.PM_SEPV_PASSWORD);

  // 平行抓取四個來源（單一來源暫時異常不影響其他來源更新）
  const [agriRes, b1Res, ctrlRes, pyraRes] = await Promise.allSettled([
    fetchAgrikitDevices(cfg),
    fetchProGatewayState(b1Base, cfg.PRO_USERNAME, cfg.PRO_PASSWORD),
    fetchProGatewayState(ctrlBase, cfg.PRO_USERNAME, cfg.PRO_PASSWORD),
    hasPmSepvCreds
      ? fetchPmSepvPyranometer(cfg)
      : Promise.reject(new Error('尚未設定 PM_SEPV_USERNAME / PM_SEPV_PASSWORD'))
  ]);

  let latestTs = current.capturedAt || '';
  const trackLatest = (ts) => {
    if (ts && ts > latestTs) latestTs = ts;
  };

  // 套用樂農主系統數據（5 大核心土壤點位）
  if (agriRes.status === 'fulfilled') {
    const bySsid = agriRes.value;
    report.agrikit.ok = true;
    for (const station of current.stations) {
      if (!station.isCoreFive) continue;
      for (const s of station.sensors) {
        const fresh = bySsid.get(s.ssid);
        if (!fresh) continue;
        if (fresh.temp !== null) s.temp = fresh.temp;
        if (fresh.moisture !== null) s.moisture = fresh.moisture;
        if (fresh.ec !== null) s.ec = fresh.ec;
        if (fresh.deviceId) s.deviceId = fresh.deviceId;
        s.status = fresh.online ? '線上' : '離線';
        if (fresh.updatedAt) {
          s.updatedAt = fresh.updatedAt;
          trackLatest(fresh.updatedAt);
        }
        report.agrikit.updated++;
      }
    }
  } else {
    report.agrikit.error = agriRes.reason?.message || String(agriRes.reason);
  }

  // 套用 B1 氣象站小主機 Pro (tb2951)
  if (b1Res.status === 'fulfilled') {
    const stMap = b1Res.value;
    report.b1Pro.ok = true;
    const b1Station = current.environmentStations.find(e => e.id === 'B1_ENV');
    if (b1Station) {
      for (const s of b1Station.sensors) {
        const fresh = stMap[s.ssid];
        if (!fresh) continue;
        if (roundNum(fresh.temperature, 1) !== null) s.temp = roundNum(fresh.temperature, 1);
        if (roundNum(fresh.humidity, 1) !== null) s.humidity = roundNum(fresh.humidity, 1);
        if (roundNum(fresh.light, 0) !== null) s.lux = roundNum(fresh.light, 0);
        s.status = fresh.state === 1 ? '線上' : '離線';
        if (fresh._lastUpdate) {
          s.updatedAt = formatTaiwanTime(fresh._lastUpdate);
          trackLatest(s.updatedAt);
        }
        report.b1Pro.updated++;
      }
    }
  } else {
    report.b1Pro.error = b1Res.reason?.message || String(b1Res.reason);
  }

  // 套用對照組小主機 Pro (tb2952：含對照組土壤 tb3035/tb2666 與光度 tb3228)
  if (ctrlRes.status === 'fulfilled') {
    const stMap = ctrlRes.value;
    report.ctrlPro.ok = true;

    const ctrlSoil = current.stations.find(st => st.id === 'CTRL');
    if (ctrlSoil) {
      for (const s of ctrlSoil.sensors) {
        const fresh = stMap[s.ssid];
        if (!fresh) continue;
        if (roundNum(fresh.temperature, 1) !== null) s.temp = roundNum(fresh.temperature, 1);
        if (roundNum(fresh.humidity, 1) !== null) s.moisture = roundNum(fresh.humidity, 1);
        if (roundNum(fresh.conductivity, 2) !== null) s.ec = roundNum(fresh.conductivity, 2);
        s.status = fresh.state === 1 ? '線上' : '離線';
        if (fresh._lastUpdate) {
          s.updatedAt = formatTaiwanTime(fresh._lastUpdate);
          trackLatest(s.updatedAt);
        }
        report.ctrlPro.updated++;
      }
    }

    const ctrlEnv = current.environmentStations.find(e => e.id === 'CTRL_ENV');
    if (ctrlEnv) {
      for (const s of ctrlEnv.sensors) {
        const fresh = stMap[s.ssid];
        if (!fresh) continue;
        if (roundNum(fresh.temperature, 1) !== null) s.temp = roundNum(fresh.temperature, 1);
        if (roundNum(fresh.humidity, 1) !== null) s.humidity = roundNum(fresh.humidity, 1);
        if (roundNum(fresh.light, 0) !== null) s.lux = roundNum(fresh.light, 0);
        s.status = fresh.state === 1 ? '線上' : '離線';
        if (fresh._lastUpdate) {
          s.updatedAt = formatTaiwanTime(fresh._lastUpdate);
          trackLatest(s.updatedAt);
        }
        report.ctrlPro.updated++;
      }
    }
  } else {
    report.ctrlPro.error = ctrlRes.reason?.message || String(ctrlRes.reason);
  }

  // 套用 SunEdge PV 工程模式日照計 (pm.sepv.com.tw, hid=289)
  if (pyraRes.status === 'fulfilled' && pyraRes.value) {
    current.pyranometer = pyraRes.value;
    report.pyranometer = {
      ok: true,
      irradianceWm2: pyraRes.value.irradianceWm2,
      updatedAt: pyraRes.value.updatedAt,
      error: null
    };
  } else {
    report.pyranometer.error = pyraRes.reason?.message || String(pyraRes.reason);
  }

  const anySuccess = report.agrikit.ok || report.b1Pro.ok || report.ctrlPro.ok || report.pyranometer.ok;
  if (!anySuccess) {
    throw new Error(
      `全部系統皆同步失敗：主系統(${report.agrikit.error}) / B1(${report.b1Pro.error}) / 對照組(${report.ctrlPro.error}) / 日照計(${report.pyranometer.error})`
    );
  }

  current.capturedAt = latestTs || formatTaiwanTime(Date.now());
  current.lastSyncedAt = formatTaiwanTime(Date.now());

  // 原子寫入 data/sensors.json
  const tmpFile = `${SENSORS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(current, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpFile, SENSORS_FILE);

  return {
    ok: true,
    capturedAt: current.capturedAt,
    lastSyncedAt: current.lastSyncedAt,
    report,
    data: current
  };
}

module.exports = { syncAllSensors };

if (require.main === module) {
  syncAllSensors()
    .then((res) => {
      console.log(`同步完成！最新偵測時間：${res.capturedAt}（同步時間：${res.lastSyncedAt}）`);
      console.log('各來源狀態：', JSON.stringify(res.report));
    })
    .catch((err) => {
      console.error('同步失敗：', err.message);
      process.exit(1);
    });
}
