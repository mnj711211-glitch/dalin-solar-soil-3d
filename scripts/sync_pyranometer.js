// 大林薯光案場 — SunEdge PV (pm.sepv.com.tw/solarv8) 工程模式日照計即時資料同步引擎
// 目標頁面：https://pm.sepv.com.tw/solarv8/engineer?hid=289（分析統計 -> 工程模式 -> 日射計 -> 日射量(W/m2)）
// 帳密來源：優先讀取環境變數 (GitHub Actions Secrets)，本機執行時自動讀取 .env（不進入 Git）

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_FILE = path.join(ROOT_DIR, '.env');
const PM_SEPV_BASE = 'https://pm.sepv.com.tw/solarv8';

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

function getTaiwanDateParts(input) {
  const d = input ? new Date(input) : new Date();
  const tw = new Date(d.getTime() + 8 * 3600 * 1000);
  const yyyy = tw.getUTCFullYear();
  const mm = String(tw.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(tw.getUTCDate()).padStart(2, '0');
  const hh = String(tw.getUTCHours()).padStart(2, '0');
  const mi = String(tw.getUTCMinutes()).padStart(2, '0');
  const ss = String(tw.getUTCSeconds()).padStart(2, '0');
  return {
    year: yyyy,
    date: `${yyyy}-${mm}-${dd}`,
    dateTime: `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`
  };
}

function parseNumberOrNull(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s || s.toUpperCase() === 'N/A' || s === '--') return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function extractHiddenVerificationToken(html) {
  const inputRe = /<input\b([^>]*)>/gi;
  let m;
  while ((m = inputRe.exec(html)) !== null) {
    const attrs = m[1];
    const getAttr = (name) => {
      const r = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
      const hit = attrs.match(r);
      return hit ? (hit[1] ?? hit[2] ?? hit[3] ?? '') : '';
    };
    if (getAttr('name') === '__RequestVerificationToken') {
      return getAttr('value');
    }
  }
  return '';
}

function normalizeSepvTime(rawTime, twYear) {
  const clean = String(rawTime || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { rawTime: '', updatedAt: '' };
  const m = clean.match(/^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}:\d{2}(?::\d{2})?)$/);
  if (m) {
    const mm = m[1].padStart(2, '0');
    const dd = m[2].padStart(2, '0');
    return {
      rawTime: `${mm}/${dd} ${m[3]}`,
      updatedAt: `${twYear}-${mm}-${dd} ${m[3]}`
    };
  }
  return { rawTime: clean, updatedAt: clean };
}

async function fetchPmSepvPyranometer(cfgInput) {
  const cfg = cfgInput || loadEnv();
  const username = cfg.PM_SEPV_USERNAME;
  const password = cfg.PM_SEPV_PASSWORD;
  const hid = String(cfg.PM_SEPV_HID || '289');

  if (!username || !password) {
    throw new Error('缺少 PM_SEPV_USERNAME 或 PM_SEPV_PASSWORD 環境變數');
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
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  // Step 1: 開啟登入頁取得 __RequestVerificationToken 與防偽 Cookie
  const returnUrl = `/solarv8/default?hid=${encodeURIComponent(hid)}`;
  const loginGetUrl = `${PM_SEPV_BASE}/user/login?ReturnUrl=${encodeURIComponent(returnUrl)}&hid=${encodeURIComponent(hid)}`;
  const getLogin = await fetch(loginGetUrl, {
    headers: { 'User-Agent': ua }
  });
  absorbCookies(getLogin);
  if (!getLogin.ok) {
    throw new Error(`無法開啟 SunEdge PV 登入頁 (HTTP ${getLogin.status})`);
  }
  const loginHtml = await getLogin.text();
  const token = extractHiddenVerificationToken(loginHtml);
  if (!token) {
    throw new Error('無法解析 SunEdge PV 登入頁的 __RequestVerificationToken');
  }

  // Step 2: 送出登入表單（手動處理重導向保留驗證 Cookie）
  const loginPostUrl = `${PM_SEPV_BASE}/User/Login?ReturnUrl=${encodeURIComponent(returnUrl)}`;
  const form = new URLSearchParams();
  form.append('__RequestVerificationToken', token);
  form.append('account', username);
  form.append('password', password);
  form.append('expires', '1');

  const postLogin = await fetch(loginPostUrl, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'User-Agent': ua,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': cookieHeader(),
      'Referer': loginGetUrl
    },
    body: form.toString()
  });
  absorbCookies(postLogin);

  let nextLoc = postLogin.headers.get('location');
  if (!nextLoc && postLogin.status === 200) {
    throw new Error('SunEdge PV 登入驗證未通過，請確認 PM_SEPV_USERNAME / PM_SEPV_PASSWORD');
  }
  for (let step = 0; step < 5 && nextLoc; step++) {
    const absUrl = nextLoc.startsWith('http') ? nextLoc : new URL(nextLoc, loginPostUrl).toString();
    if (absUrl.toLowerCase().includes('/user/login')) {
      throw new Error('SunEdge PV 登入遭導回登入頁，請確認帳號密碼是否正確');
    }
    const r = await fetch(absUrl, {
      redirect: 'manual',
      headers: { 'User-Agent': ua, 'Cookie': cookieHeader() }
    });
    absorbCookies(r);
    nextLoc = r.headers.get('location');
  }

  // Step 3: 呼叫工程模式日射計 API (EngineerHandler.ashx?type=pr)
  const tw = getTaiwanDateParts();
  const apiUrl = `${PM_SEPV_BASE}/Handlers/EngineerHandler.ashx?hid=${encodeURIComponent(hid)}&device=undefined&l2_id=&sitemode=single&date=${encodeURIComponent(tw.date)}&type=pr&method=get&page=engineer`;
  const apiRes = await fetch(apiUrl, {
    redirect: 'manual',
    headers: {
      'User-Agent': ua,
      'Accept': 'application/json, text/plain, */*',
      'Cookie': cookieHeader(),
      'Referer': `${PM_SEPV_BASE}/engineer?hid=${encodeURIComponent(hid)}`,
      'X-Requested-With': 'XMLHttpRequest'
    }
  });

  if (apiRes.status >= 300 && apiRes.status < 400) {
    throw new Error('抓取 SunEdge PV 日照計 API 遭重導向（登入工作階段無效）');
  }
  if (!apiRes.ok) {
    throw new Error(`抓取 SunEdge PV 日照計失敗 (HTTP ${apiRes.status})`);
  }

  const rawText = await apiRes.text();
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('SunEdge PV 日照計回傳非 JSON 格式（可能未通過登入驗證）');
  }

  const rows = Array.isArray(parsed?.data) ? parsed.data : [];
  if (!rows.length) {
    throw new Error('SunEdge PV 工程模式未回傳任何日照計資料');
  }

  const row = rows.find((item) =>
    String(item?.meter_id || '').trim() === '01' ||
    /日照|日射/i.test(String(item?.description || ''))
  ) || rows[0];

  const irradianceWm2 = parseNumberOrNull(row.data1);
  const etoday = parseNumberOrNull(row.etoday);
  const simPr = parseNumberOrNull(row.sim_pr);
  const realPr = parseNumberOrNull(row.real_pr);
  const { rawTime, updatedAt } = normalizeSepvTime(row.time, tw.year);

  return {
    siteName: '薯光能源．大林．糖廠薯光計劃農電共生試驗案',
    hid,
    meterId: String(row.meter_id || '01').trim(),
    description: String(row.description || '日照計').trim(),
    irradianceWm2,
    etoday,
    simPr,
    realPr,
    status: irradianceWm2 !== null ? '線上' : '離線',
    rawTime,
    updatedAt: updatedAt || tw.dateTime,
    lastSyncedAt: tw.dateTime,
    source: `${PM_SEPV_BASE}/engineer?hid=${hid}`
  };
}

module.exports = { fetchPmSepvPyranometer, parseNumberOrNull, normalizeSepvTime };

if (require.main === module) {
  fetchPmSepvPyranometer()
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
    })
    .catch((err) => {
      console.error('SunEdge PV 日照計同步失敗：', err.message);
      process.exit(1);
    });
}
