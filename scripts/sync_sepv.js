// 大林薯光案場 — SEPV 追日監控系統即時資料同步引擎（零外部依賴，Node.js 22+）
// 目標頁面：https://www.sepv.com.tw/solarV4/trk_engineer.aspx?hid=2799
// 帳密來源：優先讀取環境變數 (GitHub Actions Secrets)，本機執行時自動讀取 .env（不進入 Git）

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const TRACKERS_FILE = path.join(ROOT_DIR, 'data', 'trackers.json');
const ENV_FILE = path.join(ROOT_DIR, '.env');
const SEPV_BASE = 'https://www.sepv.com.tw/solarV4';
const CHANNELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];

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

function decodeHtml(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/<[^>]+>/g, '')
    .trim();
}

function extractSpanById(html, id) {
  const re = new RegExp(`<span[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/span>`, 'i');
  const m = html.match(re);
  return m ? decodeHtml(m[1]) : '';
}

function parseFormInputs(html) {
  const fields = new Map();
  let userField = null;
  let passField = null;
  let submitField = null;

  const inputRe = /<input\b([^>]*)>/gi;
  let m;
  while ((m = inputRe.exec(html)) !== null) {
    const attrs = m[1];
    const getAttr = (name) => {
      const r = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
      const hit = attrs.match(r);
      return hit ? (hit[1] ?? hit[2] ?? hit[3] ?? '') : '';
    };
    const name = getAttr('name');
    if (!name) continue;
    const type = (getAttr('type') || 'text').toLowerCase();
    const val = getAttr('value');

    if (type === 'hidden') {
      fields.set(name, val);
    } else if (type === 'password') {
      passField = name;
    } else if (type === 'text' && !userField) {
      userField = name;
    } else if ((type === 'submit' || type === 'image') && !submitField) {
      submitField = { name, type, val };
    }
  }

  // 解析 <select> 預設選項
  const selectRe = /<select\b[^>]*name\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/select>/gi;
  while ((m = selectRe.exec(html)) !== null) {
    const selName = m[1];
    const body = m[2];
    const selOpt = body.match(/<option[^>]*selected[^>]*value\s*=\s*["']([^"']*)["']/i)
      || body.match(/<option[^>]*value\s*=\s*["']([^"']*)["']/i);
    if (selOpt) fields.set(selName, selOpt[1]);
  }

  return { fields, userField, passField, submitField };
}

function parseEngineerHtml(html, hid) {
  const siteName = extractSpanById(html, 'lbCompany') || '嘉義大林．台糖薯光案（追日案）';
  const pageDate = extractSpanById(html, 'lbNdate');
  const pageTime = extractSpanById(html, 'lbNtime');

  const controllers = {};
  const flatTrackers = {};
  let activeCount = 0;
  let latestTime = '';

  for (let i = 0; i < 30; i++) {
    const ctrlId = extractSpanById(html, `ListView1_controller_idLabel_${i}`);
    if (!ctrlId) {
      if (i > 0) break;
      continue;
    }
    const pvNumMatch = ctrlId.match(/(\d+)$/);
    const pvKey = pvNumMatch ? `PV${Number(pvNumMatch[1])}` : ctrlId;
    const type = extractSpanById(html, `ListView1_controller_typeLabel_${i}`);
    const desc = extractSpanById(html, `ListView1_descriptionLabel_${i}`);
    const timeStr = extractSpanById(html, `ListView1_TimeLabel_${i}`).replace(/\s+/g, ' ').trim();
    const modeCode = extractSpanById(html, `ListView1_ModeLabel_${i}`);
    const trackerError = extractSpanById(html, `ListView1_trkerr_Label_${i}`);
    const warningStatus = extractSpanById(html, `ListView1_warning_status_${i}`);
    const warningDesc = extractSpanById(html, `ListView1_warning_desc_${i}`);
    const alert = extractSpanById(html, `ListView1_lbCtrlStatus_${i}`);

    const angles = {};
    const currents = {};
    for (const ch of CHANNELS) {
      const rawA = extractSpanById(html, `ListView1_${ch}_angle_${i}`);
      const rawC = extractSpanById(html, `ListView1_${ch}_max_current_${i}`);
      const numA = rawA === '' ? 0 : Number(rawA);
      const numC = rawC === '' ? 0 : Number(rawC);
      angles[ch] = Number.isFinite(numA) ? numA : 0;
      currents[ch] = Number.isFinite(numC) ? numC : 0;
      if (angles[ch] > 0) {
        activeCount++;
        flatTrackers[`${pvKey}-${ch}`] = {
          raw: angles[ch],
          current: currents[ch],
          time: timeStr
        };
      }
    }

    if (timeStr && timeStr > latestTime) latestTime = timeStr;

    controllers[pvKey] = {
      controllerId: ctrlId,
      type,
      desc,
      time: timeStr,
      modeCode,
      trackerError,
      warningStatus,
      warningDesc,
      alert,
      angles,
      currents
    };
  }

  // 解析風速計 (ListView4)
  const windRowMatch = html.match(/id=["']ListView4_itemPlaceholderContainer["'][\s\S]*?<\/table>/i);
  let windSpeedMs = null;
  let windUpdatedAt = '';
  if (windRowMatch) {
    const trs = [...windRowMatch[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    for (let rIdx = 1; rIdx < trs.length; rIdx++) {
      const tds = [...trs[rIdx][1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(x => decodeHtml(x[1]));
      if (tds.length >= 6 && tds[1]) {
        windUpdatedAt = tds[4].replace(/\s+/g, ' ').trim();
        const ws = Number(tds[5]);
        if (Number.isFinite(ws)) windSpeedMs = ws;
        break;
      }
    }
  }

  let capturedAt = '';
  if (pageDate && latestTime) {
    const yr = pageDate.split(/[\/.-]/)[0] || String(new Date().getFullYear());
    const tm = latestTime.replace('/', '-');
    capturedAt = `${yr}-${tm}`;
  } else if (pageDate && pageTime) {
    capturedAt = `${pageDate.replace(/\//g, '-')} ${pageTime}`;
  } else {
    capturedAt = formatTaiwanTime(Date.now());
  }

  return {
    siteName,
    hid: String(hid),
    source: `${SEPV_BASE}/trk_engineer.aspx?hid=${hid}`,
    capturedAt,
    lastSyncedAt: formatTaiwanTime(Date.now()),
    activeTrackerCount: activeCount,
    windSpeedMs,
    windUpdatedAt,
    controllers,
    trackers: flatTrackers
  };
}

async function fetchSepvTrackers(cfgInput) {
  const cfg = cfgInput || loadEnv();
  const username = cfg.SEPV_USERNAME;
  const password = cfg.SEPV_PASSWORD;
  const hid = cfg.SEPV_HID || '2799';

  if (!username || !password) {
    throw new Error('缺少 SEPV_USERNAME 或 SEPV_PASSWORD 環境變數');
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

  // Step 1: 取得登入頁與 ASP.NET ViewState / Session Cookie
  const loginUrl = `${SEPV_BASE}/trk_login.aspx`;
  const getLogin = await fetch(loginUrl, { headers: { 'User-Agent': ua } });
  absorbCookies(getLogin);
  if (!getLogin.ok) {
    throw new Error(`無法開啟 SEPV 登入頁 (HTTP ${getLogin.status})`);
  }
  const loginHtml = await getLogin.text();
  const { fields, userField, passField, submitField } = parseFormInputs(loginHtml);
  if (!userField || !passField) {
    throw new Error('無法解析 SEPV 登入表單欄位');
  }

  fields.set(userField, username);
  fields.set(passField, password);
  if (submitField) {
    if (submitField.type === 'image') {
      fields.set(`${submitField.name}.x`, '10');
      fields.set(`${submitField.name}.y`, '10');
    } else {
      fields.set(submitField.name, submitField.val || '登入');
    }
  }

  const body = new URLSearchParams();
  for (const [k, v] of fields.entries()) body.append(k, v);

  // Step 2: 送出登入表單（手動處理重導向以完整保留 Cookie）
  const postLogin = await fetch(loginUrl, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'User-Agent': ua,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cookie': cookieHeader(),
      'Referer': loginUrl
    },
    body: body.toString()
  });
  absorbCookies(postLogin);

  // 跟隨登入後導向（確認進入 tracker_list.aspx）
  let nextLoc = postLogin.headers.get('location');
  for (let step = 0; step < 5 && nextLoc; step++) {
    const absUrl = nextLoc.startsWith('http') ? nextLoc : new URL(nextLoc, loginUrl).toString();
    const r = await fetch(absUrl, {
      redirect: 'manual',
      headers: { 'User-Agent': ua, 'Cookie': cookieHeader() }
    });
    absorbCookies(r);
    nextLoc = r.headers.get('location');
  }

  // Step 3: 抓取大林案場工程模式頁面 trk_engineer.aspx?hid=2799
  const engUrl = `${SEPV_BASE}/trk_engineer.aspx?hid=${encodeURIComponent(hid)}`;
  const engRes = await fetch(engUrl, {
    redirect: 'manual',
    headers: {
      'User-Agent': ua,
      'Cookie': cookieHeader(),
      'Referer': `${SEPV_BASE}/tracker_list.aspx`
    }
  });
  absorbCookies(engRes);

  if (engRes.status >= 300 && engRes.status < 400) {
    const redir = engRes.headers.get('location') || '';
    if (redir.toLowerCase().includes('login')) {
      throw new Error('SEPV 登入驗證未通過，請確認 SEPV_USERNAME / SEPV_PASSWORD 是否正確');
    }
  }
  if (!engRes.ok) {
    throw new Error(`抓取 SEPV 工程頁面失敗 (HTTP ${engRes.status})`);
  }

  const engHtml = await engRes.text();
  if (!engHtml.includes('ListView1_controller_idLabel_0')) {
    throw new Error('SEPV 工程頁面未包含控制器表格資料（可能登入逾時或權限不足）');
  }

  return parseEngineerHtml(engHtml, hid);
}

async function syncSepvTrackers() {
  const cfg = loadEnv();
  const data = await fetchSepvTrackers(cfg);

  const tmpFile = `${TRACKERS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpFile, TRACKERS_FILE);

  return {
    ok: true,
    capturedAt: data.capturedAt,
    lastSyncedAt: data.lastSyncedAt,
    activeTrackerCount: data.activeTrackerCount,
    data
  };
}

module.exports = { fetchSepvTrackers, syncSepvTrackers, parseEngineerHtml };

if (require.main === module) {
  syncSepvTrackers()
    .then((res) => {
      console.log(`SEPV 追日資料同步完成！案場：${res.data.siteName}，啟用追日器：${res.activeTrackerCount} 座，擷取時間：${res.capturedAt}`);
    })
    .catch((err) => {
      console.error('SEPV 同步失敗：', err.message);
      process.exit(1);
    });
}
