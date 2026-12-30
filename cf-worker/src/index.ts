import { env } from "cloudflare:workers";

// 大林薯光案場 — Cloudflare Workers 即時同步後端代理
// 支援同步：
//   1. 樂農主系統 (agric-dashboard.webduino.io) -> 5 大土壤監測點位 (B2, C12, D7, E12, F2)
//   2. 樂農小主機 Pro tb2951 (B1 氣象站：tb3229, tb3230, tb3231)
//   3. 樂農小主機 Pro tb2952 (對照組土壤 tb3035/tb2666 + 對照組光度 tb3228)
//   4. SEPV 追日監控系統 (trk_engineer.aspx?hid=2799) -> 154 座追日角度與風速
//   5. SunEdge PV 工程模式 (pm.sepv.com.tw/solarv8, hid=289) -> 日照計日射量 (W/m2)

const AGRIKIT_CLIENT_ID = "2fe51c3e942b7103a1f89a1396b11cb1";
const SEPV_BASE = "https://www.sepv.com.tw/solarV4";
const PM_SEPV_BASE = "https://pm.sepv.com.tw/solarv8";
const CHANNELS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"] as const;
const ALLOWED_ORIGINS = new Set([
	"https://mnj711211-glitch.github.io",
	"http://127.0.0.1:3456",
	"http://localhost:3456",
]);

interface SoilSensorItem {
	name: string;
	ssid: string;
	temp: number;
	moisture: number;
	ec: number;
	updatedAt: string;
	deviceId: string;
	status: string;
}

interface EnvSensorItem {
	name: string;
	ssid: string;
	deviceId: string;
	status: string;
	temp: number;
	humidity: number;
	lux: number;
	updatedAt: string;
}

interface AgrikitDevice {
	ssid: string;
	name?: string;
	deviceId?: string;
	online: boolean;
	temp: number | null;
	moisture: number | null;
	ec: number | null;
	updatedAt: string;
}

interface ProDeviceState {
	temperature?: number;
	humidity?: number;
	conductivity?: number;
	light?: number;
	state?: number;
	_lastUpdate?: string | number;
}

interface PyranometerData {
	siteName: string;
	hid: string;
	meterId: string;
	description: string;
	irradianceWm2: number | null;
	etoday: number | null;
	simPr: number | null;
	realPr: number | null;
	status: string;
	rawTime: string;
	updatedAt: string;
	lastSyncedAt: string;
	source: string;
}

function corsHeaders(request: Request): Record<string, string> {
	const origin = request.headers.get("Origin") || "";
	const allowOrigin = ALLOWED_ORIGINS.has(origin)
		? origin
		: "https://mnj711211-glitch.github.io";
	return {
		"Access-Control-Allow-Origin": allowOrigin,
		"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type",
		"Access-Control-Max-Age": "86400",
		Vary: "Origin",
	};
}

function jsonResponse(request: Request, status: number, payload: unknown): Response {
	return new Response(JSON.stringify(payload), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
			...corsHeaders(request),
		},
	});
}

function formatTaiwanTime(input?: string | number | Date): string {
	const d = input ? new Date(input) : new Date();
	if (Number.isNaN(d.getTime())) return "";
	const tw = new Date(d.getTime() + 8 * 3600 * 1000);
	const yyyy = tw.getUTCFullYear();
	const mm = String(tw.getUTCMonth() + 1).padStart(2, "0");
	const dd = String(tw.getUTCDate()).padStart(2, "0");
	const hh = String(tw.getUTCHours()).padStart(2, "0");
	const mi = String(tw.getUTCMinutes()).padStart(2, "0");
	const ss = String(tw.getUTCSeconds()).padStart(2, "0");
	return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

function roundNum(v: unknown, digits = 2): number | null {
	const n = Number(v);
	if (!Number.isFinite(n)) return null;
	const f = Math.pow(10, digits);
	return Math.round(n * f) / f;
}

function getSetCookies(headers: Headers): string[] {
	const maybe = headers as Headers & { getSetCookie?: () => string[] };
	if (typeof maybe.getSetCookie === "function") {
		return maybe.getSetCookie();
	}
	const single = headers.get("set-cookie");
	return single ? [single] : [];
}

function createBaseSensorsTemplate() {
	return {
		siteName: "大林薯光案場",
		siteId: "1529",
		owner: "薯光能源股份有限公司",
		planner: "開陽能源股份有限公司",
		capturedAt: "",
		source: "樂農智慧農業系統 (agric-dashboard.webduino.io)",
		defaultThresholds: {
			criticalMoisture: 12,
			warningMoisture: 18,
			optimalMax: 28,
		},
		stations: [
			{
				id: "B2",
				zoneLabel: "B2 位置",
				crop: "狼尾草",
				cropCode: "napier",
				groupName: "狼尾草土壤 A 區",
				col: 6,
				rowFrac: 0.34,
				highlightColor: "#facc15",
				isCoreFive: true,
				sensors: [
					{ name: "狼尾草土壤A1", ssid: "tb3222", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "38mvyyxj", status: "離線" },
					{ name: "狼尾草土壤A2", ssid: "tb3223", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "VXw7PBX5", status: "離線" },
				] as SoilSensorItem[],
			},
			{
				id: "C12",
				zoneLabel: "C12 位置",
				crop: "樹薯",
				cropCode: "cassava",
				groupName: "樹薯土壤 A 區",
				col: 11,
				rowFrac: 0.31,
				highlightColor: "#fb923c",
				isCoreFive: true,
				sensors: [
					{ name: "樹薯土壤A1", ssid: "tb3221", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "a8r4wvNQ", status: "離線" },
					{ name: "樹薯土壤A2", ssid: "tb2636", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "e8K4jWxA", status: "離線" },
				] as SoilSensorItem[],
			},
			{
				id: "D7",
				zoneLabel: "D7 位置",
				crop: "狼尾草",
				cropCode: "napier",
				groupName: "狼尾草土壤 B 區",
				col: 13,
				rowFrac: 0.3,
				highlightColor: "#facc15",
				isCoreFive: true,
				sensors: [
					{ name: "狼尾草土壤B1", ssid: "tb3224", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "jxDY3rNB", status: "離線" },
					{ name: "狼尾草土壤B2", ssid: "tb3225", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "K8jPWjN2", status: "離線" },
				] as SoilSensorItem[],
			},
			{
				id: "E12",
				zoneLabel: "E12 位置",
				crop: "狼尾草",
				cropCode: "napier",
				groupName: "狼尾草土壤 C 區",
				col: 17,
				rowFrac: 0.28,
				highlightColor: "#facc15",
				isCoreFive: true,
				sensors: [
					{ name: "狼尾草土壤C1", ssid: "tb3226", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "78MvQyx3", status: "離線" },
					{ name: "狼尾草土壤C2", ssid: "tb3227", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "48PYWDxp", status: "離線" },
				] as SoilSensorItem[],
			},
			{
				id: "F2",
				zoneLabel: "F2 位置",
				crop: "樹薯",
				cropCode: "cassava",
				groupName: "樹薯土壤 B 區",
				col: 19,
				rowFrac: 0.27,
				highlightColor: "#fb923c",
				isCoreFive: true,
				sensors: [
					{ name: "樹薯土壤B1", ssid: "tb3052", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "VNyvnPXW", status: "離線" },
					{ name: "樹薯土壤B2", ssid: "tb2667", temp: 0, moisture: 0, ec: 0, updatedAt: "", deviceId: "vN225dNm", status: "離線" },
				] as SoilSensorItem[],
			},
			{
				id: "CTRL",
				zoneLabel: "對照組 (無遮蔭 · tb2952)",
				hostId: "tb2952",
				gatewaySsid: "tb3213",
				dashboardUrl: "https://agri.webduino.cc/VNyvRyXW/",
				crop: "樹薯對照組",
				cropCode: "control",
				groupName: "樹薯對照組土壤",
				col: 21.6,
				rowFrac: 0.06,
				highlightColor: "#e879f9",
				isCoreFive: false,
				sensors: [
					{ name: "樹薯對照組土壤1", ssid: "tb3035", deviceId: "WxYjmGNA", status: "離線", temp: 0, moisture: 0, ec: 0, updatedAt: "" },
					{ name: "樹薯對照組土壤2", ssid: "tb2666", deviceId: "VxBmw58G", status: "離線", temp: 0, moisture: 0, ec: 0, updatedAt: "" },
				] as SoilSensorItem[],
			},
		],
		environmentStations: [
			{
				id: "B1_ENV",
				zoneLabel: "B1 位置（樂農小主機 Pro · tb2951）",
				hostId: "tb2951",
				gatewaySsid: "tb3220",
				reportIntervalSec: 300,
				dashboardUrl: "https://agri.webduino.cc/QNJYgbxK/dashboard",
				col: 6,
				rowFrac: 0.14,
				sensors: [
					{ name: "溫濕光度計1 (tb3229)", ssid: "tb3229", deviceId: "axGjLp8k", status: "離線", temp: 0, humidity: 0, lux: 0, updatedAt: "" },
					{ name: "溫濕光度計2 (tb3230)", ssid: "tb3230", deviceId: "DxVRw7x4", status: "離線", temp: 0, humidity: 0, lux: 0, updatedAt: "" },
					{ name: "溫濕光度計3 (tb3231)", ssid: "tb3231", deviceId: "vxag4JXy", status: "離線", temp: 0, humidity: 0, lux: 0, updatedAt: "" },
				] as EnvSensorItem[],
			},
			{
				id: "CTRL_ENV",
				zoneLabel: "對照組光度站（樂農小主機 Pro · tb2952）",
				hostId: "tb2952",
				gatewaySsid: "tb3213",
				reportIntervalSec: 300,
				dashboardUrl: "https://agri.webduino.cc/VNyvRyXW/",
				col: 22.8,
				rowFrac: 0.38,
				sensors: [
					{ name: "樹薯對照組光度 (tb3228)", ssid: "tb3228", deviceId: "J87y5KN4", status: "離線", temp: 0, humidity: 0, lux: 0, updatedAt: "" },
				] as EnvSensorItem[],
			},
		],
		pyranometer: null as PyranometerData | null,
		lastSyncedAt: "",
	};
}

// 1. 樂農主系統 (agric-dashboard.webduino.io)
async function fetchAgrikitDevices(): Promise<Map<string, AgrikitDevice>> {
	const email = env.AGRIKIT_EMAIL;
	const password = env.AGRIKIT_PASSWORD;
	const fieldId = env.AGRIKIT_FIELD_ID || "1529";
	if (!email || !password) {
		throw new Error("缺少 AGRIKIT_EMAIL 或 AGRIKIT_PASSWORD Secret");
	}

	const jar = new Map<string, string>();
	const absorbCookies = (res: Response) => {
		for (const c of getSetCookies(res.headers)) {
			const [pair] = c.split(";");
			const eq = pair.indexOf("=");
			if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
		}
	};
	const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");

	const loginRes = await fetch("https://account.webduino.io/api/v1/auth/local/login", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			email,
			password,
			client_id: AGRIKIT_CLIENT_ID,
			grant_type: "authorization_code",
			response_type: "code",
			redirect_uri: "https://agric-dashboard.webduino.io",
		}),
	});
	absorbCookies(loginRes);
	if (!loginRes.ok) {
		throw new Error(`Webduino 登入失敗 (HTTP ${loginRes.status})`);
	}
	const loginJson = (await loginRes.json()) as { data?: { location?: string } };
	let nextUrl = loginJson?.data?.location || "";
	if (!nextUrl) {
		throw new Error("Webduino OAuth 未回傳重導向位址");
	}

	for (let i = 0; i < 6 && nextUrl; i++) {
		const r = await fetch(nextUrl, { redirect: "manual", headers: { Cookie: cookieHeader() } });
		absorbCookies(r);
		const loc = r.headers.get("location");
		if (!loc) break;
		nextUrl = loc.startsWith("http") ? loc : new URL(loc, nextUrl).toString();
	}

	const accessToken = jar.get("agri_access_token");
	if (!accessToken) {
		throw new Error("未取得 agri_access_token");
	}

	const dataRes = await fetch(`https://agric-dashboard.webduino.io/api/fields/${fieldId}/deviceData`, {
		headers: { Authorization: accessToken, Cookie: cookieHeader() },
	});
	if (!dataRes.ok) {
		throw new Error(`讀取田區設備失敗 (HTTP ${dataRes.status})`);
	}

	const list = (await dataRes.json()) as Array<{
		ssid?: string;
		name?: string;
		deviceId?: string;
		online?: boolean;
		data?: string;
		dataCreateTime?: string | number;
	}>;
	if (!Array.isArray(list)) {
		throw new Error("樂農回傳格式非陣列");
	}

	const bySsid = new Map<string, AgrikitDevice>();
	for (const item of list) {
		if (!item || !item.ssid) continue;
		const rawStr = String(item.data || "");
		const parts = rawStr.trim().split(/\s+/);
		const nums = (parts[1] || "").split(",");
		bySsid.set(item.ssid, {
			ssid: item.ssid,
			name: item.name,
			deviceId: item.deviceId,
			online: Boolean(item.online),
			temp: roundNum(nums[1], 1),
			moisture: roundNum(nums[2], 1),
			ec: roundNum(nums[3], 2),
			updatedAt: item.dataCreateTime ? formatTaiwanTime(item.dataCreateTime) : "",
		});
	}
	return bySsid;
}

// 2. 樂農小主機 Pro (透過 Cloudflare Workers Outbound WebSocket 讀取 initialData)
async function fetchProGatewayState(
	baseUrl: string,
	username: string,
	password: string,
): Promise<Record<string, ProDeviceState>> {
	if (!baseUrl) throw new Error("缺少小主機 Pro 網址");
	const cleanBase = baseUrl.replace(/\/+$/, "");
	const loginRes = await fetch(`${cleanBase}/api/auth/login`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ username: username || "admin", password: password || "" }),
	});
	if (!loginRes.ok) {
		throw new Error(`小主機 Pro 登入失敗 (${cleanBase}, HTTP ${loginRes.status})`);
	}
	const cookies = getSetCookies(loginRes.headers)
		.map((c) => c.split(";")[0])
		.join("; ");
	if (!cookies) {
		throw new Error(`小主機 Pro 未回傳 Session Cookie (${cleanBase})`);
	}

	const wsResp = await fetch(`${cleanBase}/ws`, {
		headers: {
			Upgrade: "websocket",
			Cookie: cookies,
		},
	});
	const ws = wsResp.webSocket;
	if (!ws) {
		throw new Error(`小主機 Pro 未接受 WebSocket 連線 (HTTP ${wsResp.status})`);
	}
	ws.accept();

	const payload = await new Promise<{ state?: Record<string, ProDeviceState> }>((resolve, reject) => {
		const timer = setTimeout(() => {
			try {
				ws.close(1000, "timeout");
			} catch {}
			reject(new Error(`小主機 Pro WebSocket 逾時 (${cleanBase})`));
		}, 9000);

		ws.addEventListener("message", (ev) => {
			try {
				const msg = JSON.parse(String(ev.data)) as {
					type?: string;
					payload?: { state?: Record<string, ProDeviceState> };
				};
				if (msg.type === "initialData" && msg.payload) {
					clearTimeout(timer);
					try {
						ws.close(1000, "done");
					} catch {}
					resolve(msg.payload);
				}
			} catch {}
		});
		ws.addEventListener("error", () => {
			clearTimeout(timer);
			reject(new Error(`小主機 Pro WebSocket 連線錯誤 (${cleanBase})`));
		});
		ws.addEventListener("close", () => {
			clearTimeout(timer);
		});
	});

	return payload.state || {};
}

// 3. SEPV 追日監控系統解析與抓取
function decodeHtml(str: string): string {
	return String(str || "")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/gi, "'")
		.replace(/<[^>]+>/g, "")
		.trim();
}

function extractSpanById(html: string, id: string): string {
	const re = new RegExp(`<span[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/span>`, "i");
	const m = html.match(re);
	return m ? decodeHtml(m[1]) : "";
}

function parseFormInputs(html: string) {
	const fields = new Map<string, string>();
	let userField: string | null = null;
	let passField: string | null = null;
	let submitField: { name: string; type: string; val: string } | null = null;

	const inputRe = /<input\b([^>]*)>/gi;
	let m: RegExpExecArray | null;
	while ((m = inputRe.exec(html)) !== null) {
		const attrs = m[1];
		const getAttr = (name: string) => {
			const r = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
			const hit = attrs.match(r);
			return hit ? (hit[1] ?? hit[2] ?? hit[3] ?? "") : "";
		};
		const name = getAttr("name");
		if (!name) continue;
		const type = (getAttr("type") || "text").toLowerCase();
		const val = getAttr("value");

		if (type === "hidden") {
			fields.set(name, val);
		} else if (type === "password") {
			passField = name;
		} else if (type === "text" && !userField) {
			userField = name;
		} else if ((type === "submit" || type === "image") && !submitField) {
			submitField = { name, type, val };
		}
	}

	const selectRe = /<select\b[^>]*name\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/select>/gi;
	while ((m = selectRe.exec(html)) !== null) {
		const selName = m[1];
		const body = m[2];
		const selOpt =
			body.match(/<option[^>]*selected[^>]*value\s*=\s*["']([^"']*)["']/i) ||
			body.match(/<option[^>]*value\s*=\s*["']([^"']*)["']/i);
		if (selOpt) fields.set(selName, selOpt[1]);
	}

	return { fields, userField, passField, submitField };
}

function parseEngineerHtml(html: string, hid: string) {
	const siteName = extractSpanById(html, "lbCompany") || "嘉義大林．台糖薯光案（追日案）";
	const pageDate = extractSpanById(html, "lbNdate");
	const pageTime = extractSpanById(html, "lbNtime");

	const controllers: Record<string, unknown> = {};
	const flatTrackers: Record<string, { raw: number; current: number; time: string }> = {};
	let activeCount = 0;
	let latestTime = "";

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
		const timeStr = extractSpanById(html, `ListView1_TimeLabel_${i}`).replace(/\s+/g, " ").trim();
		const modeCode = extractSpanById(html, `ListView1_ModeLabel_${i}`);
		const trackerError = extractSpanById(html, `ListView1_trkerr_Label_${i}`);
		const warningStatus = extractSpanById(html, `ListView1_warning_status_${i}`);
		const warningDesc = extractSpanById(html, `ListView1_warning_desc_${i}`);
		const alert = extractSpanById(html, `ListView1_lbCtrlStatus_${i}`);

		const angles: Record<string, number> = {};
		const currents: Record<string, number> = {};
		for (const ch of CHANNELS) {
			const rawA = extractSpanById(html, `ListView1_${ch}_angle_${i}`);
			const rawC = extractSpanById(html, `ListView1_${ch}_max_current_${i}`);
			const numA = rawA === "" ? 0 : Number(rawA);
			const numC = rawC === "" ? 0 : Number(rawC);
			angles[ch] = Number.isFinite(numA) ? numA : 0;
			currents[ch] = Number.isFinite(numC) ? numC : 0;
			if (angles[ch] > 0) {
				activeCount++;
				flatTrackers[`${pvKey}-${ch}`] = {
					raw: angles[ch],
					current: currents[ch],
					time: timeStr,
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
			currents,
		};
	}

	const windRowMatch = html.match(/id=["']ListView4_itemPlaceholderContainer["'][\s\S]*?<\/table>/i);
	let windSpeedMs: number | null = null;
	let windUpdatedAt = "";
	if (windRowMatch) {
		const trs = [...windRowMatch[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
		for (let rIdx = 1; rIdx < trs.length; rIdx++) {
			const tds = [...trs[rIdx][1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) =>
				decodeHtml(x[1]),
			);
			if (tds.length >= 6 && tds[1]) {
				windUpdatedAt = tds[4].replace(/\s+/g, " ").trim();
				const ws = Number(tds[5]);
				if (Number.isFinite(ws)) windSpeedMs = ws;
				break;
			}
		}
	}

	let capturedAt = "";
	if (pageDate && latestTime) {
		const yr = pageDate.split(/[\/.-]/)[0] || String(new Date().getFullYear());
		const tm = latestTime.replace("/", "-");
		capturedAt = `${yr}-${tm}`;
	} else if (pageDate && pageTime) {
		capturedAt = `${pageDate.replace(/\//g, "-")} ${pageTime}`;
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
		trackers: flatTrackers,
	};
}

async function fetchSepvTrackers() {
	const username = env.SEPV_USERNAME;
	const password = env.SEPV_PASSWORD;
	const hid = env.SEPV_HID || "2799";
	if (!username || !password) {
		throw new Error("缺少 SEPV_USERNAME 或 SEPV_PASSWORD Secret");
	}

	const jar = new Map<string, string>();
	const absorbCookies = (res: Response) => {
		for (const c of getSetCookies(res.headers)) {
			const [pair] = c.split(";");
			const eq = pair.indexOf("=");
			if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
		}
	};
	const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
	const ua =
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

	const loginUrl = `${SEPV_BASE}/trk_login.aspx`;
	const getLogin = await fetch(loginUrl, { headers: { "User-Agent": ua } });
	absorbCookies(getLogin);
	if (!getLogin.ok) {
		throw new Error(`無法開啟 SEPV 登入頁 (HTTP ${getLogin.status})`);
	}
	const loginHtml = await getLogin.text();
	const { fields, userField, passField, submitField } = parseFormInputs(loginHtml);
	if (!userField || !passField) {
		throw new Error("無法解析 SEPV 登入表單欄位");
	}

	fields.set(userField, username);
	fields.set(passField, password);
	if (submitField) {
		if (submitField.type === "image") {
			fields.set(`${submitField.name}.x`, "10");
			fields.set(`${submitField.name}.y`, "10");
		} else {
			fields.set(submitField.name, submitField.val || "登入");
		}
	}

	const body = new URLSearchParams();
	for (const [k, v] of fields.entries()) body.append(k, v);

	const postLogin = await fetch(loginUrl, {
		method: "POST",
		redirect: "manual",
		headers: {
			"User-Agent": ua,
			"Content-Type": "application/x-www-form-urlencoded",
			Cookie: cookieHeader(),
			Referer: loginUrl,
		},
		body: body.toString(),
	});
	absorbCookies(postLogin);

	let nextLoc = postLogin.headers.get("location");
	for (let step = 0; step < 5 && nextLoc; step++) {
		const absUrl = nextLoc.startsWith("http") ? nextLoc : new URL(nextLoc, loginUrl).toString();
		const r = await fetch(absUrl, {
			redirect: "manual",
			headers: { "User-Agent": ua, Cookie: cookieHeader() },
		});
		absorbCookies(r);
		nextLoc = r.headers.get("location");
	}

	const engUrl = `${SEPV_BASE}/trk_engineer.aspx?hid=${encodeURIComponent(hid)}`;
	const engRes = await fetch(engUrl, {
		redirect: "manual",
		headers: {
			"User-Agent": ua,
			Cookie: cookieHeader(),
			Referer: `${SEPV_BASE}/tracker_list.aspx`,
		},
	});
	absorbCookies(engRes);

	if (engRes.status >= 300 && engRes.status < 400) {
		const redir = engRes.headers.get("location") || "";
		if (redir.toLowerCase().includes("login")) {
			throw new Error("SEPV 登入驗證未通過，請確認 SEPV_USERNAME / SEPV_PASSWORD");
		}
	}
	if (!engRes.ok) {
		throw new Error(`抓取 SEPV 工程頁面失敗 (HTTP ${engRes.status})`);
	}

	const engHtml = await engRes.text();
	if (!engHtml.includes("ListView1_controller_idLabel_0")) {
		throw new Error("SEPV 工程頁面未包含控制器表格資料");
	}
	return parseEngineerHtml(engHtml, hid);
}

// 3.5 SunEdge PV (pm.sepv.com.tw/solarv8, hid=289) 工程模式日照計抓取
function getTaiwanDateParts(input?: string | number | Date) {
	const d = input ? new Date(input) : new Date();
	const tw = new Date(d.getTime() + 8 * 3600 * 1000);
	const yyyy = tw.getUTCFullYear();
	const mm = String(tw.getUTCMonth() + 1).padStart(2, "0");
	const dd = String(tw.getUTCDate()).padStart(2, "0");
	const hh = String(tw.getUTCHours()).padStart(2, "0");
	const mi = String(tw.getUTCMinutes()).padStart(2, "0");
	const ss = String(tw.getUTCSeconds()).padStart(2, "0");
	return {
		year: yyyy,
		date: `${yyyy}-${mm}-${dd}`,
		dateTime: `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`,
	};
}

function parseNumberOrNull(v: unknown): number | null {
	if (v === null || v === undefined) return null;
	const s = String(v).trim();
	if (!s || s.toUpperCase() === "N/A" || s === "--") return null;
	const n = Number(s.replace(/,/g, ""));
	return Number.isFinite(n) ? n : null;
}

function extractHiddenVerificationToken(html: string): string {
	const inputRe = /<input\b([^>]*)>/gi;
	let m: RegExpExecArray | null;
	while ((m = inputRe.exec(html)) !== null) {
		const attrs = m[1];
		const getAttr = (name: string) => {
			const r = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
			const hit = attrs.match(r);
			return hit ? (hit[1] ?? hit[2] ?? hit[3] ?? "") : "";
		};
		if (getAttr("name") === "__RequestVerificationToken") {
			return getAttr("value");
		}
	}
	return "";
}

function normalizeSepvTime(rawTime: unknown, twYear: number): { rawTime: string; updatedAt: string } {
	const clean = String(rawTime || "").replace(/\s+/g, " ").trim();
	if (!clean) return { rawTime: "", updatedAt: "" };
	const m = clean.match(/^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}:\d{2}(?::\d{2})?)$/);
	if (m) {
		const mm = m[1].padStart(2, "0");
		const dd = m[2].padStart(2, "0");
		return {
			rawTime: `${mm}/${dd} ${m[3]}`,
			updatedAt: `${twYear}-${mm}-${dd} ${m[3]}`,
		};
	}
	return { rawTime: clean, updatedAt: clean };
}

async function fetchPmSepvPyranometer(): Promise<PyranometerData> {
	const username = env.PM_SEPV_USERNAME;
	const password = env.PM_SEPV_PASSWORD;
	const hid = env.PM_SEPV_HID || "289";
	if (!username || !password) {
		throw new Error("缺少 PM_SEPV_USERNAME 或 PM_SEPV_PASSWORD Secret");
	}

	const jar = new Map<string, string>();
	const absorbCookies = (res: Response) => {
		for (const c of getSetCookies(res.headers)) {
			const [pair] = c.split(";");
			const eq = pair.indexOf("=");
			if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
		}
	};
	const cookieHeader = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
	const ua =
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

	const returnUrl = `/solarv8/default?hid=${encodeURIComponent(hid)}`;
	const loginGetUrl = `${PM_SEPV_BASE}/user/login?ReturnUrl=${encodeURIComponent(returnUrl)}&hid=${encodeURIComponent(hid)}`;
	const getLogin = await fetch(loginGetUrl, { headers: { "User-Agent": ua } });
	absorbCookies(getLogin);
	if (!getLogin.ok) {
		throw new Error(`無法開啟 SunEdge PV 登入頁 (HTTP ${getLogin.status})`);
	}
	const loginHtml = await getLogin.text();
	const token = extractHiddenVerificationToken(loginHtml);
	if (!token) {
		throw new Error("無法解析 SunEdge PV 登入頁的 __RequestVerificationToken");
	}

	const loginPostUrl = `${PM_SEPV_BASE}/User/Login?ReturnUrl=${encodeURIComponent(returnUrl)}`;
	const form = new URLSearchParams();
	form.append("__RequestVerificationToken", token);
	form.append("account", username);
	form.append("password", password);
	form.append("expires", "1");

	const postLogin = await fetch(loginPostUrl, {
		method: "POST",
		redirect: "manual",
		headers: {
			"User-Agent": ua,
			"Content-Type": "application/x-www-form-urlencoded",
			Cookie: cookieHeader(),
			Referer: loginGetUrl,
		},
		body: form.toString(),
	});
	absorbCookies(postLogin);

	let nextLoc = postLogin.headers.get("location");
	if (!nextLoc && postLogin.status === 200) {
		throw new Error("SunEdge PV 登入驗證未通過，請確認 PM_SEPV_USERNAME / PM_SEPV_PASSWORD");
	}
	for (let step = 0; step < 5 && nextLoc; step++) {
		const absUrl = nextLoc.startsWith("http") ? nextLoc : new URL(nextLoc, loginPostUrl).toString();
		if (absUrl.toLowerCase().includes("/user/login")) {
			throw new Error("SunEdge PV 登入遭導回登入頁，請確認帳號密碼");
		}
		const r = await fetch(absUrl, {
			redirect: "manual",
			headers: { "User-Agent": ua, Cookie: cookieHeader() },
		});
		absorbCookies(r);
		nextLoc = r.headers.get("location");
	}

	const tw = getTaiwanDateParts();
	const apiUrl = `${PM_SEPV_BASE}/Handlers/EngineerHandler.ashx?hid=${encodeURIComponent(hid)}&device=undefined&l2_id=&sitemode=single&date=${encodeURIComponent(tw.date)}&type=pr&method=get&page=engineer`;
	const apiRes = await fetch(apiUrl, {
		redirect: "manual",
		headers: {
			"User-Agent": ua,
			Accept: "application/json, text/plain, */*",
			Cookie: cookieHeader(),
			Referer: `${PM_SEPV_BASE}/engineer?hid=${encodeURIComponent(hid)}`,
			"X-Requested-With": "XMLHttpRequest",
		},
	});
	if (apiRes.status >= 300 && apiRes.status < 400) {
		throw new Error("抓取 SunEdge PV 日照計 API 遭重導向（登入工作階段無效）");
	}
	if (!apiRes.ok) {
		throw new Error(`抓取 SunEdge PV 日照計失敗 (HTTP ${apiRes.status})`);
	}

	const rawText = await apiRes.text();
	let parsed: {
		data?: Array<{
			meter_id?: string;
			description?: string;
			time?: string;
			data1?: string | number;
			etoday?: string | number;
			sim_pr?: string | number;
			real_pr?: string | number;
		}>;
	};
	try {
		parsed = JSON.parse(rawText);
	} catch {
		throw new Error("SunEdge PV 日照計回傳非 JSON 格式");
	}

	const rows = Array.isArray(parsed?.data) ? parsed.data : [];
	if (!rows.length) {
		throw new Error("SunEdge PV 工程模式未回傳任何日照計資料");
	}

	const row =
		rows.find(
			(item) =>
				String(item?.meter_id || "").trim() === "01" ||
				/日照|日射/i.test(String(item?.description || "")),
		) || rows[0];

	const irradianceWm2 = parseNumberOrNull(row.data1);
	const etoday = parseNumberOrNull(row.etoday);
	const simPr = parseNumberOrNull(row.sim_pr);
	const realPr = parseNumberOrNull(row.real_pr);
	const { rawTime, updatedAt } = normalizeSepvTime(row.time, tw.year);

	return {
		siteName: "薯光能源．大林．糖廠薯光計劃農電共生試驗案",
		hid: String(hid),
		meterId: String(row.meter_id || "01").trim(),
		description: String(row.description || "日照計").trim(),
		irradianceWm2,
		etoday,
		simPr,
		realPr,
		status: irradianceWm2 !== null ? "線上" : "離線",
		rawTime,
		updatedAt: updatedAt || tw.dateTime,
		lastSyncedAt: tw.dateTime,
		source: `${PM_SEPV_BASE}/engineer?hid=${hid}`,
	};
}

// 4. 整合同步五套系統
async function syncAllSystems() {
	const b1Base = env.B1_PRO_BASE_URL || "https://agri.webduino.cc/QNJYgbxK";
	const ctrlBase = env.CTRL_PRO_BASE_URL || "https://agri.webduino.cc/VNyvRyXW";

	const [agriRes, b1Res, ctrlRes, sepvRes, pyraRes] = await Promise.allSettled([
		fetchAgrikitDevices(),
		fetchProGatewayState(b1Base, env.PRO_USERNAME, env.PRO_PASSWORD),
		fetchProGatewayState(ctrlBase, env.PRO_USERNAME, env.PRO_PASSWORD),
		fetchSepvTrackers(),
		fetchPmSepvPyranometer(),
	]);

	const current = createBaseSensorsTemplate();
	const report = {
		agrikit: { ok: false, updated: 0, error: null as string | null },
		b1Pro: { ok: false, updated: 0, error: null as string | null },
		ctrlPro: { ok: false, updated: 0, error: null as string | null },
		sepv: { ok: false, count: 0, capturedAt: null as string | null, error: null as string | null },
		pyranometer: {
			ok: false,
			irradianceWm2: null as number | null,
			updatedAt: null as string | null,
			error: null as string | null,
		},
	};

	let latestTs = "";
	const trackLatest = (ts: string) => {
		if (ts && ts > latestTs) latestTs = ts;
	};

	if (agriRes.status === "fulfilled") {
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
				s.status = fresh.online ? "線上" : "離線";
				if (fresh.updatedAt) {
					s.updatedAt = fresh.updatedAt;
					trackLatest(fresh.updatedAt);
				}
				report.agrikit.updated++;
			}
		}
	} else {
		report.agrikit.error = agriRes.reason instanceof Error ? agriRes.reason.message : String(agriRes.reason);
	}

	if (b1Res.status === "fulfilled") {
		const stMap = b1Res.value;
		report.b1Pro.ok = true;
		const b1Station = current.environmentStations.find((e) => e.id === "B1_ENV");
		if (b1Station) {
			for (const s of b1Station.sensors) {
				const fresh = stMap[s.ssid];
				if (!fresh) continue;
				const t = roundNum(fresh.temperature, 1);
				const h = roundNum(fresh.humidity, 1);
				const l = roundNum(fresh.light, 0);
				if (t !== null) s.temp = t;
				if (h !== null) s.humidity = h;
				if (l !== null) s.lux = l;
				s.status = fresh.state === 1 ? "線上" : "離線";
				if (fresh._lastUpdate) {
					s.updatedAt = formatTaiwanTime(fresh._lastUpdate);
					trackLatest(s.updatedAt);
				}
				report.b1Pro.updated++;
			}
		}
	} else {
		report.b1Pro.error = b1Res.reason instanceof Error ? b1Res.reason.message : String(b1Res.reason);
	}

	if (ctrlRes.status === "fulfilled") {
		const stMap = ctrlRes.value;
		report.ctrlPro.ok = true;

		const ctrlSoil = current.stations.find((st) => st.id === "CTRL");
		if (ctrlSoil) {
			for (const s of ctrlSoil.sensors) {
				const fresh = stMap[s.ssid];
				if (!fresh) continue;
				const t = roundNum(fresh.temperature, 1);
				const h = roundNum(fresh.humidity, 1);
				const c = roundNum(fresh.conductivity, 2);
				if (t !== null) s.temp = t;
				if (h !== null) s.moisture = h;
				if (c !== null) s.ec = c;
				s.status = fresh.state === 1 ? "線上" : "離線";
				if (fresh._lastUpdate) {
					s.updatedAt = formatTaiwanTime(fresh._lastUpdate);
					trackLatest(s.updatedAt);
				}
				report.ctrlPro.updated++;
			}
		}

		const ctrlEnv = current.environmentStations.find((e) => e.id === "CTRL_ENV");
		if (ctrlEnv) {
			for (const s of ctrlEnv.sensors) {
				const fresh = stMap[s.ssid];
				if (!fresh) continue;
				const t = roundNum(fresh.temperature, 1);
				const h = roundNum(fresh.humidity, 1);
				const l = roundNum(fresh.light, 0);
				if (t !== null) s.temp = t;
				if (h !== null) s.humidity = h;
				if (l !== null) s.lux = l;
				s.status = fresh.state === 1 ? "線上" : "離線";
				if (fresh._lastUpdate) {
					s.updatedAt = formatTaiwanTime(fresh._lastUpdate);
					trackLatest(s.updatedAt);
				}
				report.ctrlPro.updated++;
			}
		}
	} else {
		report.ctrlPro.error = ctrlRes.reason instanceof Error ? ctrlRes.reason.message : String(ctrlRes.reason);
	}

	let trackersData: ReturnType<typeof parseEngineerHtml> | null = null;
	if (sepvRes.status === "fulfilled") {
		trackersData = sepvRes.value;
		report.sepv = {
			ok: true,
			count: trackersData.activeTrackerCount,
			capturedAt: trackersData.capturedAt,
			error: null,
		};
	} else {
		report.sepv.error = sepvRes.reason instanceof Error ? sepvRes.reason.message : String(sepvRes.reason);
	}

	let pyranometerData: PyranometerData | null = null;
	if (pyraRes.status === "fulfilled") {
		pyranometerData = pyraRes.value;
		current.pyranometer = pyranometerData;
		report.pyranometer = {
			ok: true,
			irradianceWm2: pyranometerData.irradianceWm2,
			updatedAt: pyranometerData.updatedAt,
			error: null,
		};
	} else {
		report.pyranometer.error = pyraRes.reason instanceof Error ? pyraRes.reason.message : String(pyraRes.reason);
	}

	const anySensorOk = report.agrikit.ok || report.b1Pro.ok || report.ctrlPro.ok;
	if (!anySensorOk && !report.sepv.ok && !report.pyranometer.ok) {
		throw new Error(
			`全部來源同步失敗：主系統(${report.agrikit.error}) / B1(${report.b1Pro.error}) / 對照組(${report.ctrlPro.error}) / SEPV(${report.sepv.error}) / 日照計(${report.pyranometer.error})`,
		);
	}

	const nowTw = formatTaiwanTime(Date.now());
	current.capturedAt = latestTs || nowTw;
	current.lastSyncedAt = nowTw;

	return {
		ok: true,
		capturedAt: current.capturedAt,
		lastSyncedAt: current.lastSyncedAt,
		report,
		data: anySensorOk ? current : null,
		trackers: trackersData,
		pyranometer: pyranometerData,
	};
}

export default {
	async fetch(request: Request): Promise<Response> {
		if (request.method === "OPTIONS") {
			return new Response(null, { status: 204, headers: corsHeaders(request) });
		}

		const url = new URL(request.url);
		const pathname = url.pathname.replace(/\/+$/, "") || "/";

		if (
			request.method === "GET" &&
			(pathname === "/" || pathname === "/health" || pathname === "/api/capabilities")
		) {
			return jsonResponse(request, 200, {
				ok: true,
				service: "dalin-solar-live-sync",
				liveSync: true,
				sepvLiveSync: true,
				pyranometerLiveSync: true,
			});
		}

		if ((request.method === "POST" || request.method === "GET") && pathname === "/api/sync") {
			const t0 = Date.now();
			try {
				const result = await syncAllSystems();
				console.log(
					JSON.stringify({
						event: "sync_complete",
						durationMs: Date.now() - t0,
						report: result.report,
					}),
				);
				return jsonResponse(request, 200, result);
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				console.error(JSON.stringify({ event: "sync_error", durationMs: Date.now() - t0, error: msg }));
				return jsonResponse(request, 500, { ok: false, error: msg });
			}
		}

		if (
			(request.method === "POST" || request.method === "GET") &&
			pathname === "/api/sync-trackers"
		) {
			const t0 = Date.now();
			try {
				const data = await fetchSepvTrackers();
				console.log(
					JSON.stringify({
						event: "sync_trackers_complete",
						durationMs: Date.now() - t0,
						count: data.activeTrackerCount,
					}),
				);
				return jsonResponse(request, 200, {
					ok: true,
					capturedAt: data.capturedAt,
					lastSyncedAt: data.lastSyncedAt,
					activeTrackerCount: data.activeTrackerCount,
					data,
				});
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				console.error(
					JSON.stringify({ event: "sync_trackers_error", durationMs: Date.now() - t0, error: msg }),
				);
				return jsonResponse(request, 500, { ok: false, error: msg });
			}
		}

		if (
			(request.method === "POST" || request.method === "GET") &&
			pathname === "/api/sync-pyranometer"
		) {
			const t0 = Date.now();
			try {
				const data = await fetchPmSepvPyranometer();
				console.log(
					JSON.stringify({
						event: "sync_pyranometer_complete",
						durationMs: Date.now() - t0,
						irradianceWm2: data.irradianceWm2,
					}),
				);
				return jsonResponse(request, 200, {
					ok: true,
					updatedAt: data.updatedAt,
					lastSyncedAt: data.lastSyncedAt,
					data,
				});
			} catch (err) {
				const msg = err instanceof Error ? err.message : String(err);
				console.error(
					JSON.stringify({ event: "sync_pyranometer_error", durationMs: Date.now() - t0, error: msg }),
				);
				return jsonResponse(request, 500, { ok: false, error: msg });
			}
		}

		return jsonResponse(request, 404, { ok: false, error: "Not Found" });
	},
} satisfies ExportedHandler;
