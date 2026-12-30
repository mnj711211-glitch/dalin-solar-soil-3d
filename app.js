// 大林薯光案場 — Three.js 3D 太陽能追日陣列與土壤補水可視化系統
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// ============================================================
// 1. 工程配置圖 20 排追日陣列幾何定義（對應開陽能源設計圖 Col 20 -> Col 1）
// ============================================================
const COLUMN_LAYOUT = [
  { col: 20, strings: ['F5', 'F6', 'F7', 'F8'], zStart: -28.0, zEnd: 17.5, crop: 'cassava' },
  { col: 19, strings: ['F1', 'F2', 'F3', 'F4'], zStart: -27.2, zEnd: 19.0, crop: 'cassava' },
  { col: 18, strings: ['E16', 'E17', 'E18', 'E19', 'E20'], zStart: -26.5, zEnd: 24.5, crop: 'napier' },
  { col: 17, strings: ['E11', 'E12', 'E13', 'E14', 'E15'], zStart: -25.8, zEnd: 26.0, crop: 'napier' },
  { col: 16, strings: ['E6', 'E7', 'E8', 'E9', 'E10'], zStart: -25.0, zEnd: 26.5, crop: 'napier' },
  { col: 15, strings: ['E1', 'E2', 'E3', 'E4', 'E5'], zStart: -24.2, zEnd: 29.0, crop: 'napier' },
  { col: 14, strings: ['D11', 'D12', 'D13', 'D14', 'D15'], zStart: -23.5, zEnd: 28.0, crop: 'napier' },
  { col: 13, strings: ['D6', 'D7', 'D8', 'D9', 'D10'], zStart: -22.8, zEnd: 28.0, crop: 'napier' },
  { col: 12, strings: ['D1', 'D2', 'D3', 'D4', 'D5'], zStart: -22.0, zEnd: 28.5, crop: 'napier' },
  { col: 11, strings: ['C11', 'C12', 'C13', 'C14', 'C15'], zStart: -21.2, zEnd: 30.5, crop: 'cassava' },
  { col: 10, strings: ['C6', 'C7', 'C8', 'C9', 'C10'], zStart: -20.5, zEnd: 33.5, crop: 'cassava' },
  { col: 9,  strings: ['C1', 'C2', 'C3', 'C4', 'C5'], zStart: -19.8, zEnd: 31.5, crop: 'cassava' },
  { col: 8,  strings: ['B9', 'B10', 'B11', 'B12', 'B13'], zStart: -19.0, zEnd: 29.5, crop: 'napier' },
  { col: 7,  strings: ['B5', 'B6', 'B7', 'B8'], zStart: -18.2, zEnd: 24.5, crop: 'napier' },
  { col: 6,  strings: ['B1', 'B2', 'B3', 'B4'], zStart: -17.5, zEnd: 25.0, crop: 'napier' },
  { col: 5,  strings: ['A10', 'A11', 'A12', 'A13'], zStart: -16.8, zEnd: 23.0, crop: 'napier' },
  { col: 4,  strings: ['A7', 'A8', 'A9'], zStart: -16.0, zEnd: 15.5, crop: 'napier' },
  { col: 3,  strings: ['A4', 'A5', 'A6'], zStart: -15.2, zEnd: 14.5, crop: 'napier' },
  { col: 2,  strings: ['A2', 'A3'], zStart: -14.5, zEnd: 2.5, crop: 'napier' },
  { col: 1,  strings: ['A1'], zStart: -13.8, zEnd: -4.5, crop: 'napier' }
];

const TRACKER_ZONES = [
  { id: 'M1', name: 'M1 區', minCol: 1, maxCol: 5, label: '1–5 排', slavesLabel: 'A1～A13', color: '#0284c7' },
  { id: 'M2', name: 'M2 區', minCol: 6, maxCol: 8, label: '6–8 排', slavesLabel: 'B1～B13', color: '#16a34a' },
  { id: 'M3', name: 'M3 區', minCol: 9, maxCol: 11, label: '9–11 排', slavesLabel: 'C1～C15', color: '#c026d3' },
  { id: 'M4', name: 'M4 區', minCol: 12, maxCol: 14, label: '12–14 排', slavesLabel: 'D1～D15', color: '#4f46e5' },
  { id: 'M5', name: 'M5 區', minCol: 15, maxCol: 18, label: '15–18 排', slavesLabel: 'E1～E20', color: '#15803d' },
  { id: 'M6', name: 'M6 區', minCol: 19, maxCol: 20, label: '19–20 排', slavesLabel: 'F1～F8', color: '#d97706' }
];

function getZoneForCol(col) {
  return TRACKER_ZONES.find(z => col >= z.minCol && col <= z.maxCol) || TRACKER_ZONES[0];
}

const COL_SPACING = 4.9;
const PANEL_WIDTH = 2.35;
const TRACKER_GCR = PANEL_WIDTH / COL_SPACING; // 地面覆蓋率 ≈ 0.4796（用於 NREL 逆追蹤防遮蔭）
const MAX_TILT_DEG = 50; // 單軸追日標準最大機械傾角 ±50°
const SITE_GPS = {
  lat: 23.610300627951755,
  lon: 120.45784779034716,
  tzOffset: 8 // 台灣標準時間 UTC+8
};
const FIELD_BOUNDS = { minX: -58, maxX: 56, minZ: -38, maxZ: 40 };

function colToX(colNumber) {
  // Col 20 在最左，Col 1 在最右，完全對齊工程配置圖
  return (10.5 - colNumber) * COL_SPACING;
}

function getStationWorldPos(station) {
  const x = colToX(station.col);
  const colDef = COLUMN_LAYOUT.find(c => c.col === Math.round(station.col));
  if (colDef) {
    // 往右（+X 方向）平移半個排距，讓感測立桿與主機箱位於兩排追日模組正中間走道，不穿刺模組
    const aisleX = x + COL_SPACING * 0.5;
    const z = colDef.zStart + (colDef.zEnd - colDef.zStart) * station.rowFrac;
    return new THREE.Vector3(aisleX, 0, z);
  }
  // 對照組位於左上角無遮蔭空地
  const z = -29 + station.rowFrac * 45;
  return new THREE.Vector3(x, 0, z);
}

// 判斷該站點哪一支探頭位於「往後 25m」（南側）：
// - B2 站現場與其餘四站相反：A1 (sensorIdx === 0) 在原位、A2 (sensorIdx === 1) 在往後 25 米
// - 其餘核心四站（C12/D7/E12/F2）：2 號 (sensorIdx === 1) 留在原位、1 號 (sensorIdx === 0) 往後 25 米
function isBackSensor(station, sensorIdx) {
  if (!station.isCoreFive) return sensorIdx === 0;
  if (station.id === 'B2') return sensorIdx === 1;
  return sensorIdx === 0;
}

// 單支土壤偵測器獨立座標：
function getSensorWorldPos(station, sensorIdx) {
  const base = getStationWorldPos(station);
  if (station.isCoreFive) {
    const zOffset = isBackSensor(station, sensorIdx) ? 25 : 0;
    return new THREE.Vector3(base.x, 0, base.z + zOffset);
  }
  // 對照組兩支錯開 6 米
  const ctrlOffset = sensorIdx === 0 ? 6 : 0;
  return new THREE.Vector3(base.x, 0, base.z + ctrlOffset);
}

// ============================================================
// 2. 全域狀態管理
// ============================================================
const CLOUD_LIVE_API_BASE = 'https://dalin-solar-live-sync.shaowei711211.workers.dev';

let rawSnapshot = null;
let trackerMapping = null;
let rawTrackerSnapshot = null;
let trackerValues = new Map(); // key: 'PV1-A' -> { raw, current, time }
let state = {
  stations: [],
  environmentStations: [],
  pyranometer: null,
  selectedStationId: 'B2',
  selectedEnvId: null,
  selectedPyranometer: false,
  selectedTrackerKey: null,
  liveSyncAvailable: false,
  sepvLiveSyncAvailable: false,
  liveSyncApiBase: '',
  metricMode: 'minMoisture', // minMoisture | avgMoisture | temp | ec
  criticalThreshold: 12,
  warningThreshold: 18,
  heatOpacity: 0.82,
  trackerSourceMode: 'sepv', // 'sepv' | 'solar'
  angleScaleMode: 'abs100',  // 'abs100' (÷100 顯示 225.30°) | 'offset180' (顯示 朝西 45.30°)
  trackerPreset: 'live',     // 'live' | 'vehA' | 'vehB' | 'clean' | 'flat' | 'custom'
  anomalyThresholdPct: 10.0, // 各追日分區異常判定門檻（佔全行程 90° 之百分比，10% = ±9.0°）
  anomalyThresholdDeg: 9.0,  // 對應度數（anomalyThresholdPct / 100 * 90）
  showTrackerAnomalyLabels: false,
  solarDate: '2026-12-15',
  sunHour: 15.08,
  backtracking: true,
  panelOpacity: 0.82,
  showSoilSensors: true,
  showControlGroup: false,
  showLabels: true,
  autoSun: false,
  controlPanelDock: 'bottom', // 'bottom' | 'left'
  controlPanelHidden: false
};

// Three.js 物件參考
let scene, camera, renderer, labelRenderer, controls, sunLight, hemiLight, sunSphere, sunArcLine, sunRayLine;
let trackerPivots = [];
let trackerRegistry = new Map(); // key: 'PV1-A' -> { meta, pivot, panelMesh, panelMat, worldPos, anomalyLabel }
let lastZoneStats = new Map();   // key: 'Z1'..'Z4' -> { zone, count, medianRaw, minRaw, maxRaw, anomalies }
let clickableTrackerMeshes = [];
let panelBaseTexture = null;
let panelMaterial = null;
let heatmapCanvas, heatmapCtx, heatmapTexture, heatmapMesh;
let stationVisuals = new Map();
let envVisuals = [];
let clickableMeshes = [];
let cameraAnim = null;

// ============================================================
// 3. 指標計算與顏色對應（排除離線歸零 0/0/0 感測器，避免誤報急需補水）
// ============================================================
function isSensorValid(s) {
  if (!s) return false;
  const m = Number(s.moisture);
  const t = Number(s.temp);
  const e = Number(s.ec);
  // 溫濕電導三者同時為 0 代表感測器離線或尚未回傳有效數值
  if (m === 0 && t === 0 && e === 0) return false;
  return Number.isFinite(m);
}

function getSingleSensorMetrics(s) {
  if (!isSensorValid(s)) {
    return {
      valid: false,
      moisture: 0,
      temp: 0,
      ec: 0,
      status: 'offline',
      statusLabel: '離線／無數值',
      displayValue: null,
      unit: ''
    };
  }
  const moisture = Number(s.moisture);
  const temp = Number(s.temp);
  const ec = Number(s.ec);
  let status = 'healthy';
  let statusLabel = '水分充足';
  if (moisture < state.criticalThreshold) {
    status = 'critical';
    statusLabel = '急需補水';
  } else if (moisture < state.warningThreshold) {
    status = 'warning';
    statusLabel = '建議補水';
  }
  let displayValue = moisture;
  let unit = '%';
  if (state.metricMode === 'temp') {
    displayValue = temp;
    unit = '°C';
  } else if (state.metricMode === 'ec') {
    displayValue = ec;
    unit = 'ms/cm';
  }
  return { valid: true, moisture, temp, ec, status, statusLabel, displayValue, unit };
}

function getStationMetrics(station) {
  const validSensors = station.sensors.filter(isSensorValid);
  const offlineCount = station.sensors.length - validSensors.length;

  if (validSensors.length === 0) {
    return {
      validCount: 0,
      offlineCount,
      minMoisture: 0,
      avgMoisture: 0,
      maxTemp: 0,
      avgTemp: 0,
      avgEc: 0,
      status: 'offline',
      statusLabel: '設備離線',
      displayValue: 0,
      unit: '%'
    };
  }

  const moistures = validSensors.map(s => Number(s.moisture));
  const temps = validSensors.map(s => Number(s.temp));
  const ecs = validSensors.map(s => Number(s.ec));
  const minMoisture = Math.min(...moistures);
  const avgMoisture = moistures.reduce((a, b) => a + b, 0) / moistures.length;
  const maxTemp = Math.max(...temps);
  const avgTemp = temps.reduce((a, b) => a + b, 0) / temps.length;
  const avgEc = ecs.reduce((a, b) => a + b, 0) / ecs.length;

  let activeMoisture = state.metricMode === 'avgMoisture' ? avgMoisture : minMoisture;
  let status = 'healthy';
  let statusLabel = '水分充足';
  if (activeMoisture < state.criticalThreshold) {
    status = 'critical';
    statusLabel = '急需補水';
  } else if (activeMoisture < state.warningThreshold) {
    status = 'warning';
    statusLabel = '建議補水';
  }

  let displayValue = minMoisture;
  let unit = '%';
  if (state.metricMode === 'avgMoisture') {
    displayValue = avgMoisture;
    unit = '%';
  } else if (state.metricMode === 'temp') {
    displayValue = avgTemp;
    unit = '°C';
  } else if (state.metricMode === 'ec') {
    displayValue = avgEc;
    unit = 'ms/cm';
  }

  return {
    validCount: validSensors.length,
    offlineCount,
    minMoisture,
    avgMoisture,
    maxTemp,
    avgTemp,
    avgEc,
    status,
    statusLabel,
    displayValue,
    unit
  };
}

function lerpColorRGB(c1, c2, t) {
  const clamped = Math.max(0, Math.min(1, t));
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * clamped),
    Math.round(c1[1] + (c2[1] - c1[1]) * clamped),
    Math.round(c1[2] + (c2[2] - c1[2]) * clamped)
  ];
}

function valueToHeatRGB(val) {
  if (state.metricMode === 'temp') {
    // 22°C (藍) -> 28°C (綠) -> 32°C (黃) -> 37°C (紅)
    if (val <= 26) return lerpColorRGB([37, 99, 235], [34, 197, 94], (val - 22) / 4);
    if (val <= 32) return lerpColorRGB([34, 197, 94], [250, 204, 21], (val - 26) / 6);
    return lerpColorRGB([250, 204, 21], [239, 68, 68], (val - 32) / 5);
  }
  if (state.metricMode === 'ec') {
    // 0.00 (紫灰低肥) -> 0.08 (黃) -> 0.25 (亮青綠)
    if (val <= 0.08) return lerpColorRGB([148, 163, 184], [250, 204, 21], val / 0.08);
    return lerpColorRGB([250, 204, 21], [16, 185, 129], (val - 0.08) / 0.18);
  }
  // 土壤含水率：依門檻動態對應 紅 -> 橘 -> 綠 -> 青藍
  const crit = state.criticalThreshold;
  const warn = Math.max(crit + 2, state.warningThreshold);
  const opt = warn + 8;
  if (val <= crit * 0.5) return [185, 28, 28];
  if (val <= crit) return lerpColorRGB([220, 38, 38], [239, 68, 68], (val - crit * 0.5) / (crit * 0.5));
  if (val <= warn) return lerpColorRGB([239, 68, 68], [245, 158, 11], (val - crit) / (warn - crit));
  if (val <= opt) return lerpColorRGB([245, 158, 11], [34, 197, 94], (val - warn) / (opt - warn));
  return lerpColorRGB([34, 197, 94], [6, 182, 212], (val - opt) / 10);
}

function statusToHex(status) {
  if (status === 'critical') return 0xef4444;
  if (status === 'warning') return 0xf59e0b;
  if (status === 'offline') return 0x94a3b8;
  return 0x22c55e;
}

// ============================================================
// 4. 初始化 Three.js 場景、光線、案場地形與太陽能追日陣列
// ============================================================
function createSolarPanelTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  // 單晶矽深藍底色
  const grad = ctx.createLinearGradient(0, 0, 256, 512);
  grad.addColorStop(0, '#0f2557');
  grad.addColorStop(0.5, '#173576');
  grad.addColorStop(1, '#0d1e47');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  // 鋁框與模組接縫
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
  }
  for (let y = 0; y <= 512; y += 32) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
  }

  // 較粗的模組邊框
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 252, 252);
  ctx.strokeRect(2, 258, 252, 252);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function initScene() {
  const webglEl = document.getElementById('webgl-container');
  const labelEl = document.getElementById('label-container');

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcceaff);
  scene.fog = new THREE.FogExp2(0xe2f2ff, 0.0020);

  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.5, 600);
  camera.position.set(2, 92, 122);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  webglEl.appendChild(renderer.domElement);

  labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.domElement.style.position = 'absolute';
  labelRenderer.domElement.style.top = '0';
  labelRenderer.domElement.style.pointerEvents = 'none';
  labelEl.appendChild(labelRenderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI / 2 - 0.04;
  controls.minDistance = 14;
  controls.maxDistance = 210;
  controls.target.set(-1, 0, -2);

  // 光源（白天晴空農田自然日光配置）
  hemiLight = new THREE.HemisphereLight(0xdff2ff, 0x8bb567, 1.15);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xfffaf0, 2.15);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -80;
  sunLight.shadow.camera.right = 80;
  sunLight.shadow.camera.top = 65;
  sunLight.shadow.camera.bottom = -65;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 240;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  // 晴空天球與白雲
  buildDaytimeSky();

  // 太陽視覺球 + 3D 太陽運行弧線 + 陽光指向線
  sunSphere = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  scene.add(sunSphere);

  sunArcLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xd97706, transparent: true, opacity: 0.72 })
  );
  scene.add(sunArcLine);

  sunRayLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.42 })
  );
  scene.add(sunRayLine);

  buildEnvironmentGround();
  buildFarmlandTrees();
  buildSolarTrackerArray();
  buildLandmarks();
  buildHeatmapLayer();
  rebuildSolarArc();
  updateSunAndTrackers();

  // 射線點擊選取 3D 站點
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downPos = { x: 0, y: 0 };

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY };
    cameraAnim = null;
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    if (dist > 6) return;
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    if (state.showSoilSensors) {
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0 && hits[0].object.userData.stationId) {
        selectStation(hits[0].object.userData.stationId, true, hits[0].object.userData.sensorIdx);
        return;
      }
    }
    const panelHits = raycaster.intersectObjects(clickableTrackerMeshes, false);
    if (panelHits.length > 0 && panelHits[0].object.userData.trackerKey) {
      selectTracker(panelHits[0].object.userData.trackerKey, false);
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function buildDaytimeSky() {
  // 晴朗藍天漸層穹頂（上藍下白，像白天置身嘉義大林田野）
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 32;
  skyCanvas.height = 512;
  const sctx = skyCanvas.getContext('2d');
  const grad = sctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#4ba3e3');
  grad.addColorStop(0.32, '#8ed0f9');
  grad.addColorStop(0.50, '#ddf1ff');
  grad.addColorStop(0.56, '#f2f9ff');
  grad.addColorStop(1.0, '#e8f3e3');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 32, 512);

  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(360, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  scene.add(skyDome);

  // 高空柔白雲朵群
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
  const cloudCenters = [
    [-115, 78, -110, 1.3],
    [20, 86, -135, 1.5],
    [135, 74, -85, 1.2],
    [-140, 72, 45, 1.1],
    [125, 82, 90, 1.4],
    [-35, 92, 130, 1.25]
  ];
  const puffGeo = new THREE.SphereGeometry(1, 10, 8);
  cloudCenters.forEach(([cx, cy, cz, sc]) => {
    const cg = new THREE.Group();
    cg.position.set(cx, cy, cz);
    const puffs = [
      [0, 0, 0, 11, 4.2, 6.5],
      [-9, -0.8, 1.5, 8, 3.2, 5.2],
      [9.5, -0.6, -1, 8.5, 3.4, 5.5],
      [3.5, 1.6, 0.8, 7.2, 3.5, 5.0]
    ];
    puffs.forEach(([px, py, pz, sx, sy, sz]) => {
      const m = new THREE.Mesh(puffGeo, cloudMat);
      m.position.set(px * sc, py * sc, pz * sc);
      m.scale.set(sx * sc, sy * sc, sz * sc);
      cg.add(m);
    });
    scene.add(cg);
  });
}

function createFarmlandTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  // 陽光草地與農田底色
  ctx.fillStyle = '#97c268';
  ctx.fillRect(0, 0, 1024, 1024);

  // 鄰近農田拼布塊（甘蔗田、草地、翻耕田畦）
  const plots = [
    { x: 0, y: 0, w: 320, h: 280, fill: '#88b658', stripe: 'rgba(65,105,35,0.16)', dir: 'h' },
    { x: 328, y: 0, w: 360, h: 260, fill: '#a4cb70', stripe: 'rgba(85,125,40,0.14)', dir: 'v' },
    { x: 696, y: 0, w: 328, h: 310, fill: '#7ead4e', stripe: 'rgba(55,95,30,0.16)', dir: 'h' },
    { x: 0, y: 288, w: 290, h: 360, fill: '#b8a57a', stripe: 'rgba(120,90,48,0.18)', dir: 'v' },
    { x: 298, y: 268, w: 390, h: 380, fill: '#8fbe5c', stripe: 'rgba(62,102,32,0.13)', dir: 'h' },
    { x: 696, y: 318, w: 328, h: 340, fill: '#79a84a', stripe: 'rgba(50,88,28,0.16)', dir: 'v' },
    { x: 0, y: 656, w: 350, h: 368, fill: '#86b554', stripe: 'rgba(60,98,32,0.15)', dir: 'h' },
    { x: 358, y: 656, w: 330, h: 368, fill: '#a6c96c', stripe: 'rgba(92,126,45,0.14)', dir: 'v' },
    { x: 696, y: 666, w: 328, h: 358, fill: '#c2b086', stripe: 'rgba(130,98,55,0.16)', dir: 'h' }
  ];
  plots.forEach((p) => {
    ctx.fillStyle = p.fill;
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.strokeStyle = p.stripe;
    ctx.lineWidth = 3;
    if (p.dir === 'h') {
      for (let yy = p.y + 8; yy < p.y + p.h; yy += 14) {
        ctx.beginPath(); ctx.moveTo(p.x, yy); ctx.lineTo(p.x + p.w, yy); ctx.stroke();
      }
    } else {
      for (let xx = p.x + 8; xx < p.x + p.w; xx += 14) {
        ctx.beginPath(); ctx.moveTo(xx, p.y); ctx.lineTo(xx, p.y + p.h); ctx.stroke();
      }
    }
  });

  // 田埂小徑線
  ctx.strokeStyle = 'rgba(214, 200, 168, 0.72)';
  ctx.lineWidth = 7;
  [324, 692].forEach(x => { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 1024); ctx.stroke(); });
  [284, 652].forEach(y => { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke(); });

  // 細微自然雜點增加土地真實感
  for (let i = 0; i < 4500; i++) {
    const rx = (i * 197) % 1024;
    const ry = (i * 353) % 1024;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,240,0.06)' : 'rgba(40,70,20,0.06)';
    ctx.fillRect(rx, ry, 4, 4);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFieldSoilTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c4b28a';
  ctx.fillRect(0, 0, 512, 512);
  // 南北向耕作田畦與淺草紋理
  for (let x = 0; x < 512; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? 'rgba(122, 164, 78, 0.28)' : 'rgba(150, 118, 72, 0.16)';
    ctx.fillRect(x, 0, 9, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWaterSurfaceTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 512, 512);
  g.addColorStop(0, '#2a6f92');
  g.addColorStop(0.5, '#3483ab');
  g.addColorStop(1, '#276585');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // 柔和陽光水波紋
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 60; i++) {
    const x = (i * 73) % 512;
    const y = (i * 41) % 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 22, y - 4, x + 44, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addWaterwayLabel(text, x, z, rotZ = 0, width = 16, height = 3.8) {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 76;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(10, 8, 300, 60, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 32px "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 160, 39);

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = rotZ;
  mesh.position.set(x, 0.16, z);
  scene.add(mesh);
}

function buildFarmlandTrees() {
  // 僅保留外圍遠岸樹叢（鹿掘溝對岸、旱知溪南岸與西／北遠端田埂），完全移除案場右側堤岸近距離樹木，避免任何視角遮擋太陽能模組
  const treeSpots = [
    // 鹿掘溝東岸（寬闊湖泊對岸樹林）
    [98, -36, 1.4], [104, -14, 1.35], [116, 10, 1.35], [114, 34, 1.4], [84, 58, 1.45], [74, 82, 1.4], [68, 108, 1.35],
    // 旱知溪南岸（細長小溪對岸樹叢與大林育菁親水公園綠意）
    [-92, 26, 1.25], [-70, 36, 1.3], [-48, 44, 1.25], [-26, 52, 1.2], [-6, 62, 1.25],
    // 西側與北側外圍田埂零星防風林
    [-68, 8, 1.25], [-72, -10, 1.2], [-68, -28, 1.35], [-60, -42, 1.2]
  ];

  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 2.6, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5836, roughness: 0.92 });
  const crownGeo = new THREE.DodecahedronGeometry(2.3, 1);
  const crownMat1 = new THREE.MeshStandardMaterial({ color: 0x3f7f2b, roughness: 0.86 });
  const crownMat2 = new THREE.MeshStandardMaterial({ color: 0x5c9e38, roughness: 0.82 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const crowns1 = new THREE.InstancedMesh(crownGeo, crownMat1, treeSpots.length);
  const crowns2 = new THREE.InstancedMesh(crownGeo, crownMat2, treeSpots.length);

  const dummy = new THREE.Object3D();
  treeSpots.forEach(([x, z, s], idx) => {
    dummy.position.set(x, 1.2 * s, z);
    dummy.scale.set(s, s, s);
    dummy.rotation.set(0, idx * 1.1, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x, 3.6 * s, z);
    dummy.scale.set(s * 1.1, s * 0.95, s * 1.1);
    dummy.updateMatrix();
    crowns1.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(x + 0.85 * s, 4.4 * s, z - 0.65 * s);
    dummy.scale.set(s * 0.78, s * 0.72, s * 0.78);
    dummy.updateMatrix();
    crowns2.setMatrixAt(idx, dummy.matrix);
  });

  trunks.castShadow = true;
  crowns1.castShadow = true;
  crowns2.castShadow = true;
  scene.add(trunks, crowns1, crowns2);
}

function buildEnvironmentGround() {
  // 外圍大片嘉義大林陽光農田地景
  const farmTex = createFarmlandTexture();
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(580, 580),
    new THREE.MeshStandardMaterial({ map: farmTex, roughness: 0.95, metalness: 0.0 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.18;
  outerGround.receiveShadow = true;
  scene.add(outerGround);

  // 案場梯形邊界（對應工程圖圍籬形狀）
  const boundaryPts = [
    new THREE.Vector3(-53, 0.04, -33),
    new THREE.Vector3(52, 0.04, -18),
    new THREE.Vector3(49, 0.04, -2),
    new THREE.Vector3(24, 0.04, 34),
    new THREE.Vector3(-12, 0.04, 38),
    new THREE.Vector3(-51, 0.04, 24),
    new THREE.Vector3(-53, 0.04, -33)
  ];

  // 案場內土壤與作物底面（日間自然耕地質感，襯托熱區與深藍太陽能板）
  const fieldShape = new THREE.Shape();
  fieldShape.moveTo(boundaryPts[0].x, -boundaryPts[0].z);
  for (let i = 1; i < boundaryPts.length; i++) {
    fieldShape.lineTo(boundaryPts[i].x, -boundaryPts[i].z);
  }
  const fieldGeo = new THREE.ShapeGeometry(fieldShape);
  const fieldMesh = new THREE.Mesh(
    fieldGeo,
    new THREE.MeshStandardMaterial({ map: createFieldSoilTexture(), color: 0xe9e4d5, roughness: 0.95 })
  );
  fieldMesh.rotation.x = -Math.PI / 2;
  fieldMesh.position.y = -0.05;
  fieldMesh.receiveShadow = true;
  scene.add(fieldMesh);

  // 案場圍籬邊界線（農地綠色網籬線）
  const lineGeo = new THREE.BufferGeometry().setFromPoints(boundaryPts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x365314, transparent: true, opacity: 0.85 });
  scene.add(new THREE.Line(lineGeo, lineMat));

  // 北側（上方）砂石農路（對應衛星圖上方米白砂石便道）
  const roadGeo = new THREE.PlaneGeometry(132, 5.4);
  const roadMesh = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({ color: 0xe7dec7, roughness: 0.96 })
  );
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.rotation.z = -Math.atan2(15, 105);
  roadMesh.position.set(0, -0.03, -28.6);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // 東南側堤岸水泥農路（緊貼案場右側邊界與鹿掘溝之間的堤岸道路）
  const leveePts = [
    [57, -14], [52, -2], [44, 12], [33, 28], [22, 43], [11, 55]
  ];
  const leveeMat = new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.94 });
  for (let i = 0; i < leveePts.length - 1; i++) {
    const [x1, z1] = leveePts[i];
    const [x2, z2] = leveePts[i + 1];
    const len = Math.hypot(x2 - x1, z2 - z1) + 1.2;
    const ang = Math.atan2(z2 - z1, x2 - x1);
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.8), leveeMat);
    seg.rotation.x = -Math.PI / 2;
    seg.rotation.z = -ang;
    seg.position.set((x1 + x2) / 2, -0.02, (z1 + z2) / 2);
    seg.receiveShadow = true;
    scene.add(seg);
  }

  // 共用水面材質（鹿掘溝 + 旱知溪）
  const waterTex = createWaterSurfaceTexture();
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: 0x3b8fb8,
    roughness: 0.22,
    metalness: 0.16
  });

  // 1. 右側（東／東南側）：「鹿掘溝」（依紅框衛星圖真實寬闊湖泊比例：北端窄入水口、中段東灣外凸、南段寬闊滯洪湖面）
  const lujuePts = [
    [72, -52], [65, -34], [58, -16], [53, -2], [46, 12], [35, 28], [24, 44], [18, 56], [10, 74], [0, 92],
    [18, 108], [46, 118], [62, 104], [60, 82], [68, 56], [82, 38], [108, 32], [112, 18], [94, 6], [96, -12], [86, -34], [84, -52]
  ];
  const lujueShape = new THREE.Shape();
  lujueShape.moveTo(lujuePts[0][0], -lujuePts[0][1]);
  for (let i = 1; i < lujuePts.length; i++) {
    lujueShape.lineTo(lujuePts[i][0], -lujuePts[i][1]);
  }
  lujueShape.closePath();
  const lujueMesh = new THREE.Mesh(new THREE.ShapeGeometry(lujueShape), waterMat);
  lujueMesh.rotation.x = -Math.PI / 2;
  lujueMesh.position.y = -0.08;
  scene.add(lujueMesh);

  // 2. 下方（西南／南側）：「旱知溪」（依紅框比例為細長小溪，寬度僅約 5m，遠窄於右側鹿掘溝湖泊）
  const hanzhiPts = [
    [-135, -4], [-96, 13], [-60, 28], [-26, 41], [2, 49], [22, 53],
    [19, 59], [-1, 54.5], [-29, 46], [-63, 33], [-99, 18], [-135, 1.5]
  ];
  const hanzhiShape = new THREE.Shape();
  hanzhiShape.moveTo(hanzhiPts[0][0], -hanzhiPts[0][1]);
  for (let i = 1; i < hanzhiPts.length; i++) {
    hanzhiShape.lineTo(hanzhiPts[i][0], -hanzhiPts[i][1]);
  }
  hanzhiShape.closePath();
  const hanzhiMesh = new THREE.Mesh(new THREE.ShapeGeometry(hanzhiShape), waterMat);
  hanzhiMesh.rotation.x = -Math.PI / 2;
  hanzhiMesh.position.y = -0.07;
  scene.add(hanzhiMesh);

  // 旱知溪細溪跌水工白條（配合 5m 細長溪寬）
  const weirMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.85 });
  [-12, -9].forEach((wx, i) => {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 5.0), weirMat);
    bar.rotation.x = -Math.PI / 2;
    bar.rotation.z = 0.28;
    bar.position.set(wx, -0.05, 48 + i * 0.9);
    scene.add(bar);
  });

  // 鹿掘溝湖面與細長旱知溪水標
  addWaterwayLabel('💧 鹿掘溝（湖泊）', 50, 56, 0.92, 20, 4.4);
  addWaterwayLabel('💧 旱知溪', -48, 36, -0.38, 12.5, 2.9);

  // 東北角聚落農舍（對應衛星圖右上角「大林農電共生試驗案場」旁鐵皮農舍）
  const neShed = new THREE.Group();
  const shed1 = new THREE.Mesh(
    new THREE.BoxGeometry(9, 3.6, 7),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6 })
  );
  shed1.position.set(0, 1.8, 0);
  const roof1 = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 0.35, 7.6),
    new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.45 })
  );
  roof1.position.set(0, 3.75, 0);
  neShed.add(shed1, roof1);
  neShed.position.set(56, 0, -40);
  neShed.rotation.y = 0.42;
  scene.add(neShed);

  // 四邊方位地標（右＝東 E、左＝西 W、上＝北 N、下＝南 S）
  const compassItems = [
    { text: '東 E（鹿掘溝側）', x: 76, z: -2, color: '#0369a1' },
    { text: '西 W（日落）', x: -64, z: 3, color: '#c2410c' },
    { text: '北 N', x: 0, z: -36, color: '#334155' },
    { text: '南 S（旱知溪側）', x: -18, z: 72, color: '#0369a1' }
  ];
  compassItems.forEach((item) => {
    const c = document.createElement('canvas');
    c.width = 280;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.roundRect(4, 6, 272, 52, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = item.color;
    ctx.font = 'bold 24px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.text, 140, 33);

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(13.5, 3.1),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(item.x, 0.16, item.z);
    scene.add(mesh);
  });
}

function buildSolarTrackerArray() {
  panelBaseTexture = createSolarPanelTexture();
  panelMaterial = new THREE.MeshStandardMaterial({
    map: panelBaseTexture,
    roughness: 0.28,
    metalness: 0.35,
    transparent: true,
    opacity: state.panelOpacity,
    side: THREE.DoubleSide
  });

  const postMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 });
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.3 });
  const napierMat = new THREE.MeshStandardMaterial({ color: 0x4c8c30, roughness: 0.9 });
  const cassavaMat = new THREE.MeshStandardMaterial({ color: 0x6ea836, roughness: 0.88 });

  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.5, 6);
  const postMatrices = [];

  // 建立從控箱 ID (A1..F8) 快速索引表
  const slaveById = new Map();
  if (trackerMapping && Array.isArray(trackerMapping.slaves)) {
    trackerMapping.slaves.forEach((sl) => slaveById.set(sl.id, sl));
  }

  trackerPivots = [];
  trackerRegistry.clear();
  clickableTrackerMeshes = [];

  // 全場 154 座單支追日器皆採統一實體長度（2 片模組，與 A1 相同尺寸）
  const UNIT_TRACKER_LEN = 4.78;
  const CH_GAP = 0.42;
  const SLAVE_GAP = 0.72;

  COLUMN_LAYOUT.forEach((colDef) => {
    const x = colToX(colDef.col);
    const segCount = colDef.strings.length;

    // 計算該排全部 154 座中對應從控箱之真實總長度（1 通道從控如 A3/A6/A13/B4/B13/C5/C15/D5/D10/D15/E5/E10/E15/E20 只佔 1 座長度）
    let cursorZ = colDef.zStart;
    const placements = [];
    for (let s = 0; s < segCount; s++) {
      const slaveId = colDef.strings[s];
      const slMeta = slaveById.get(slaveId);
      const channels = slMeta?.channels?.length ? slMeta.channels : [`${slaveId}-1`];
      const chCount = channels.length;

      for (let c = 0; c < chCount; c++) {
        const subCenterZ = cursorZ + UNIT_TRACKER_LEN / 2;
        placements.push({
          slaveId,
          slMeta,
          chKey: channels[c],
          chIndex: c,
          chCount,
          subCenterZ
        });
        cursorZ += UNIT_TRACKER_LEN;
        if (c < chCount - 1) cursorZ += CH_GAP;
      }
      if (s < segCount - 1) cursorZ += SLAVE_GAP;
    }

    const actualLength = Math.max(UNIT_TRACKER_LEN, cursorZ - colDef.zStart);
    const centerZ = colDef.zStart + actualLength / 2;

    // 1. 下方作物綠帶（對齊該排實際模組起訖長度）
    const cropStrip = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.55, actualLength * 0.98),
      colDef.crop === 'napier' ? napierMat : cassavaMat
    );
    cropStrip.position.set(x, 0.26, centerZ);
    cropStrip.receiveShadow = true;
    scene.add(cropStrip);

    // 2. 立柱（依實際長度配置，每座中心及端點穩固支撐）
    const postCount = Math.max(2, Math.ceil(actualLength / 9) + 1);
    for (let i = 0; i < postCount; i++) {
      const pz = colDef.zStart + (actualLength * i) / (postCount - 1);
      const m = new THREE.Matrix4().makeTranslation(x, 1.25, pz);
      postMatrices.push(m);
    }

    // 3. 建立該排所有獨立追日轉軸群組（每座固定 UNIT_TRACKER_LEN，2 片模組）
    placements.forEach(({ slaveId, slMeta, chKey, chIndex, chCount, subCenterZ }) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, 2.55, subCenterZ);

      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, UNIT_TRACKER_LEN, 6), tubeMat);
      tube.rotation.x = Math.PI / 2;
      pivot.add(tube);

      const mat = panelMaterial.clone();
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.07, UNIT_TRACKER_LEN), mat);
      panel.position.set(0, 0.14, 0);
      panel.castShadow = true;
      panel.receiveShadow = true;
      panel.userData.trackerKey = chKey;
      pivot.add(panel);

      // 建立 3D 異常／選取浮動標籤（預設隱藏，異常或被選取時顯示）
      const lblDiv = document.createElement('div');
      lblDiv.className = 'label-3d tracker-label';
      lblDiv.addEventListener('click', (e) => {
        e.stopPropagation();
        selectTracker(chKey, true);
      });
      const lblObj = new CSS2DObject(lblDiv);
      lblObj.position.set(0, 2.2, 0);
      lblObj.visible = false;
      pivot.add(lblObj);

      scene.add(pivot);
      trackerPivots.push(pivot);
      clickableTrackerMeshes.push(panel);

      const [pvKey, chLetter] = chKey.split('-');
      const zoneObj = getZoneForCol(colDef.col);
      trackerRegistry.set(chKey, {
        key: chKey,
        pvKey: pvKey || '',
        ch: chLetter || '',
        slaveId,
        pnpg: slMeta?.pnpg || slaveId,
        master: slMeta?.master || '',
        col: colDef.col,
        zoneId: zoneObj.id,
        zoneName: `${zoneObj.name} (${zoneObj.label})`,
        slaveIdx: slMeta?.slaveIdx?.[chIndex] ?? null,
        uid: slMeta?.uid || '',
        cleanDeg: slMeta?.cleanDeg ?? 180,
        vehADeg: slMeta?.vehADeg ?? 180,
        vehBDeg: slMeta?.vehBDeg ?? 180,
        note: slMeta?.note || '',
        channelOrder: chIndex + 1,
        channelTotal: chCount,
        pivot,
        panelMesh: panel,
        panelMat: mat,
        worldPos: new THREE.Vector3(x, 2.55, subCenterZ),
        labelObj: lblObj,
        labelDiv: lblDiv
      });
    });

    // 4. 排號地標（每排北側端點小牌 — 白底深字高對比）
    const numCanvas = document.createElement('canvas');
    numCanvas.width = 64;
    numCanvas.height = 64;
    const nctx = numCanvas.getContext('2d');
    nctx.fillStyle = 'rgba(255,255,255,0.95)';
    nctx.beginPath(); nctx.arc(32, 32, 26, 0, Math.PI * 2); nctx.fill();
    nctx.strokeStyle = '#475569';
    nctx.lineWidth = 3.5;
    nctx.stroke();
    nctx.fillStyle = '#0f172a';
    nctx.font = 'bold 28px sans-serif';
    nctx.textAlign = 'center';
    nctx.textBaseline = 'middle';
    nctx.fillText(String(colDef.col), 32, 33);

    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 2.1),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(numCanvas), transparent: true })
    );
    badge.rotation.x = -Math.PI / 2;
    badge.position.set(x, 0.09, colDef.zStart - 2.2);
    scene.add(badge);
  });

  // 批次渲染所有立柱（效能極佳）
  const instPosts = new THREE.InstancedMesh(postGeo, postMat, postMatrices.length);
  postMatrices.forEach((m, idx) => instPosts.setMatrixAt(idx, m));
  instPosts.castShadow = true;
  scene.add(instPosts);

  // 北側六大追日主控分區地面標示牌（M1:1-5 / M2:6-8 / M3:9-11 / M4:12-14 / M5:15-18 / M6:19-20）
  TRACKER_ZONES.forEach((z) => {
    const xLeft = colToX(z.maxCol) - 1.6;
    const xRight = colToX(z.minCol) + 1.6;
    const cx = (xLeft + xRight) / 2;
    const spanW = Math.max(7.6, xRight - xLeft);
    const colsInZone = COLUMN_LAYOUT.filter(c => c.col >= z.minCol && c.col <= z.maxCol);
    const minZ = Math.min(...colsInZone.map(c => c.zStart)) - 5.6;

    // 分區色帶線
    const barMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(spanW, 0.45),
      new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.82 })
    );
    barMesh.rotation.x = -Math.PI / 2;
    barMesh.position.set(cx, 0.1, minZ + 1.3);
    scene.add(barMesh);

    const zc = document.createElement('canvas');
    zc.width = 320;
    zc.height = 68;
    const zctx = zc.getContext('2d');
    zctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    zctx.strokeStyle = z.color;
    zctx.lineWidth = 4;
    zctx.beginPath();
    zctx.roundRect(4, 6, 312, 56, 14);
    zctx.fill();
    zctx.stroke();
    zctx.fillStyle = z.color;
    zctx.font = 'bold 26px "Microsoft JhengHei", sans-serif';
    zctx.textAlign = 'center';
    zctx.textBaseline = 'middle';
    zctx.fillText(`${z.name}（${z.label}）`, 160, 35);

    const planeW = Math.min(11.6, Math.max(7.6, spanW * 0.92));
    const labelPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(planeW, 2.2),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(zc), transparent: true })
    );
    labelPlane.rotation.x = -Math.PI / 2;
    labelPlane.position.set(cx, 0.11, minZ - 0.5);
    scene.add(labelPlane);
  });
}

function buildLandmarks() {
  // 已依需求移除最右側藍色「追日監控機房」與標籤，避免遮擋第 1～4 排太陽能模組視線

  // 左上角無遮蔭對照組標示框（涵蓋對照組土壤與外側對照組光度站）
  const ctrlZone = new THREE.Mesh(
    new THREE.PlaneGeometry(14.0, 21.0),
    new THREE.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
  );
  ctrlZone.rotation.x = -Math.PI / 2;
  ctrlZone.position.set(colToX(22.2), 0.07, -19.5);
  scene.add(ctrlZone);
  envVisuals.push({ group: ctrlZone, isControlOnly: true });
}

// ============================================================
// 5. IDW 空間插值補水熱區圖層
// ============================================================
function buildHeatmapLayer() {
  heatmapCanvas = document.createElement('canvas');
  heatmapCanvas.width = 256;
  heatmapCanvas.height = 256;
  heatmapCtx = heatmapCanvas.getContext('2d');

  heatmapTexture = new THREE.CanvasTexture(heatmapCanvas);
  heatmapTexture.minFilter = THREE.LinearFilter;
  heatmapTexture.magFilter = THREE.LinearFilter;

  const width = FIELD_BOUNDS.maxX - FIELD_BOUNDS.minX;
  const depth = FIELD_BOUNDS.maxZ - FIELD_BOUNDS.minZ;
  const geo = new THREE.PlaneGeometry(width, depth);
  const mat = new THREE.MeshBasicMaterial({
    map: heatmapTexture,
    transparent: true,
    opacity: state.heatOpacity,
    depthWrite: false
  });

  heatmapMesh = new THREE.Mesh(geo, mat);
  heatmapMesh.rotation.x = -Math.PI / 2;
  heatmapMesh.position.set(
    (FIELD_BOUNDS.minX + FIELD_BOUNDS.maxX) / 2,
    0.16,
    (FIELD_BOUNDS.minZ + FIELD_BOUNDS.maxZ) / 2
  );
  scene.add(heatmapMesh);
}

// 判斷點位是否在案場梯形範圍內（用來裁切熱區邊界）
function isInsideSitePolygon(x, z) {
  const poly = [
    [-52.5, -32.5], [51.5, -17.5], [48.5, -1.5],
    [23.5, 33.5], [-12.0, 37.5], [-50.5, 23.5]
  ];
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    const intersect = ((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function redrawHeatmap() {
  if (!heatmapCtx) return;
  const W = heatmapCanvas.width;
  const H = heatmapCanvas.height;
  const imgData = heatmapCtx.createImageData(W, H);
  const data = imgData.data;

  // 以核心 5 區內所有「有效（非離線歸零）」的獨立感測器座標（2號原位、1號往後25m）進行 IDW 空間插值
  const corePoints = [];
  state.stations
    .filter(st => st.isCoreFive)
    .forEach(st => {
      st.sensors.forEach((s, idx) => {
        const sm = getSingleSensorMetrics(s);
        if (!sm.valid) return;
        const pos = getSensorWorldPos(st, idx);
        corePoints.push({ x: pos.x, z: pos.z, val: sm.displayValue });
      });
    });

  if (corePoints.length === 0) {
    heatmapCtx.clearRect(0, 0, W, H);
    heatmapTexture.needsUpdate = true;
    return;
  }

  const minX = FIELD_BOUNDS.minX;
  const maxX = FIELD_BOUNDS.maxX;
  const minZ = FIELD_BOUNDS.minZ;
  const maxZ = FIELD_BOUNDS.maxZ;

  for (let py = 0; py < H; py++) {
    const wz = minZ + (py / (H - 1)) * (maxZ - minZ);
    for (let px = 0; px < W; px++) {
      const wx = minX + (px / (W - 1)) * (maxX - minX);
      const idx = (py * W + px) * 4;

      if (!isInsideSitePolygon(wx, wz)) {
        data[idx + 3] = 0;
        continue;
      }

      let weightSum = 0;
      let valSum = 0;
      let minDist = Infinity;

      for (let k = 0; k < corePoints.length; k++) {
        const dx = wx - corePoints[k].x;
        // Z 方向沿著追日排稍微拉長影響權重，更符合灌排走向
        const dz = (wz - corePoints[k].z) * 0.55;
        const d2 = dx * dx + dz * dz + 12;
        if (d2 < minDist) minDist = d2;
        const w = 1 / Math.pow(d2, 1.35);
        weightSum += w;
        valSum += w * corePoints[k].val;
      }

      const interpVal = valSum / weightSum;
      const [r, g, b] = valueToHeatRGB(interpVal);
      // 感測站周邊顯色較飽滿，遠端邊緣略柔化
      const proximityAlpha = Math.max(135, Math.min(235, Math.round(240 - Math.sqrt(minDist) * 1.45)));
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = proximityAlpha;
    }
  }

  heatmapCtx.putImageData(imgData, 0, 0);
  heatmapTexture.needsUpdate = true;
  heatmapMesh.material.opacity = state.heatOpacity;
}

// ============================================================
// 6. 3D 土壤感測站與氣象站標記（每組兩支獨立立桿：2 號原位、1 號往後 25m）
// ============================================================
function buildSensorObjects() {
  // 清除舊物件
  stationVisuals.forEach(v => {
    scene.remove(v.group);
    if (v.label && v.label.element) v.label.element.remove();
  });
  stationVisuals.clear();
  clickableMeshes = [];

  state.stations.forEach((station) => {
    // 錯落設定各站前排（2號原位）與後排（1號 +25m）標籤高度，避免視角重疊
    const frontHeights = { F2: 6.2, E12: 14.5, D7: 6.2, C12: 14.5, B2: 6.2, CTRL: 14.5 };
    const backHeights  = { F2: 13.0, E12: 6.2, D7: 13.0, C12: 6.2, B2: 13.0, CTRL: 7.5 };

    station.sensors.forEach((sensor, sensorIdx) => {
      const pos = getSensorWorldPos(station, sensorIdx);
      const visKey = `${station.id}_${sensorIdx}`;
      const isBackProbe = isBackSensor(station, sensorIdx); // 核心站點區分原位與往後 25m（B2 為 A1 原位／A2 往後 25m）
      const group = new THREE.Group();
      group.position.copy(pos);

      // 地面影響圈與脈衝警示環
      const baseRing = new THREE.Mesh(
        new THREE.RingGeometry(1.85, 2.4, 36),
        new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      baseRing.rotation.x = -Math.PI / 2;
      baseRing.position.y = 0.25;
      group.add(baseRing);

      const pulseRing = new THREE.Mesh(
        new THREE.RingGeometry(2.5, 3.0, 36),
        new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
      );
      pulseRing.rotation.x = -Math.PI / 2;
      pulseRing.position.y = 0.24;
      group.add(pulseRing);

      // IoT 感測立桿 + 小主機箱（2 號主收集箱稍大、1 號遠端探桿精巧清晰）
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.13, 0.15, 4.3, 10),
        new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.55, roughness: 0.35 })
      );
      pole.position.y = 2.15;
      pole.castShadow = true;
      group.add(pole);

      const box = new THREE.Mesh(
        new THREE.BoxGeometry(isBackProbe ? 0.72 : 0.9, isBackProbe ? 0.85 : 1.05, 0.6),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
      );
      box.position.y = 3.45;
      box.castShadow = true;
      group.add(box);

      // 頂端狀態光球 + 垂直光柱
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x22c55e,
        emissiveIntensity: 0.82
      });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.58, 18, 18), beaconMat);
      beacon.position.y = 4.8;
      group.add(beacon);

      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 1.25, 9.0, 16, 1, true), beamMat);
      beam.position.y = 4.5;
      group.add(beam);

      // 透明加大點擊碰撞體
      const hitArea = new THREE.Mesh(
        new THREE.CylinderGeometry(2.4, 2.4, 7.2, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitArea.position.y = 3.6;
      hitArea.userData.stationId = station.id;
      hitArea.userData.sensorIdx = sensorIdx;
      group.add(hitArea);
      clickableMeshes.push(hitArea);

      const labelY = (isBackProbe ? backHeights[station.id] : frontHeights[station.id]) || 7.0;
      if (labelY > 7.5) {
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.045, labelY - 4.8, 6),
          new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55 })
        );
        stem.position.y = 4.8 + (labelY - 4.8) / 2;
        group.add(stem);
      }

      // 浮動 HTML 標籤
      const div = document.createElement('div');
      div.className = 'label-3d';
      div.addEventListener('click', (e) => {
        e.stopPropagation();
        selectStation(station.id, true, sensorIdx);
      });
      const label = new CSS2DObject(div);
      label.position.set(0, labelY, 0);
      group.add(label);

      scene.add(group);
      stationVisuals.set(visKey, {
        group,
        baseRing,
        pulseRing,
        beacon,
        beaconMat,
        beam,
        beamMat,
        label,
        div,
        stationId: station.id,
        sensorIdx
      });
    });
  });

  // 建立 B1 氣象站與對照組光度計標籤
  state.environmentStations.forEach((envSt) => {
    const pos = getStationWorldPos(envSt);
    const group = new THREE.Group();
    group.position.copy(pos);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.14, 4.8, 8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.5, roughness: 0.35 })
    );
    pole.position.y = 2.4;
    group.add(pole);

    const avgTemp = (envSt.sensors.reduce((a, s) => a + s.temp, 0) / envSt.sensors.length).toFixed(1);
    const avgHum = (envSt.sensors.reduce((a, s) => a + s.humidity, 0) / envSt.sensors.length).toFixed(1);
    const avgLux = Math.round(envSt.sensors.reduce((a, s) => a + s.lux, 0) / envSt.sensors.length);

    const div = document.createElement('div');
    div.className = 'label-3d env-label';
    div.style.pointerEvents = 'auto';
    div.title = `點選檢視 ${envSt.zoneLabel} 明細`;
    div.addEventListener('click', (e) => {
      e.stopPropagation();
      selectEnvStation(envSt.id, true);
    });
    div.innerHTML = `
      <div class="l-title">🌤 ${envSt.id === 'B1_ENV' ? 'B1 氣象站 (tb2951)' : '對照組光度 (tb2952)'}</div>
      <div class="l-val">${avgTemp}°C / ${avgHum}%</div>
      <div class="l-sub">${Math.round(avgLux / 1000)}k lux</div>
    `;
    const label = new CSS2DObject(div);
    label.position.set(0, envSt.id === 'B1_ENV' ? 18.0 : 8.2, 0);
    group.add(label);
    scene.add(group);
    envVisuals.push({ id: envSt.id, group, label, div, isControlOnly: true });
  });
}

function updateEnvHeaderAndLabels() {
  // 更新頂部實測時間與 B1 氣象摘要
  if (rawSnapshot?.capturedAt) {
    document.getElementById('captured-time').textContent = rawSnapshot.capturedAt;
  }
  const b1 = state.environmentStations.find(e => e.id === 'B1_ENV');
  if (b1) {
    const t = (b1.sensors.reduce((a, s) => a + s.temp, 0) / b1.sensors.length).toFixed(1);
    const h = (b1.sensors.reduce((a, s) => a + s.humidity, 0) / b1.sensors.length).toFixed(0);
    const l = Math.round(b1.sensors.reduce((a, s) => a + s.lux, 0) / b1.sensors.length / 1000);
    document.getElementById('env-summary').textContent = `${t}°C / ${h}% / ${l}k lux`;
  }
  updatePyranometerSummaryUI();
  // 同步更新 B1 與對照組 3D 浮動標籤數值
  envVisuals.forEach(item => {
    if (!item.id || !item.div) return;
    const envSt = state.environmentStations.find(e => e.id === item.id);
    if (!envSt) return;
    const avgTemp = (envSt.sensors.reduce((a, s) => a + s.temp, 0) / envSt.sensors.length).toFixed(1);
    const avgHum = (envSt.sensors.reduce((a, s) => a + s.humidity, 0) / envSt.sensors.length).toFixed(1);
    const avgLux = Math.round(envSt.sensors.reduce((a, s) => a + s.lux, 0) / envSt.sensors.length);
    item.div.innerHTML = `
      <div class="l-title">🌤 ${envSt.id === 'B1_ENV' ? 'B1 氣象站 (tb2951)' : '對照組光度 (tb2952)'}</div>
      <div class="l-val">${avgTemp}°C / ${avgHum}%</div>
      <div class="l-sub">${Math.round(avgLux / 1000)}k lux</div>
    `;
  });
}

function formatIrradianceLevel(wm2) {
  if (wm2 === null || wm2 === undefined || !Number.isFinite(Number(wm2))) {
    return { label: '無有效讀值／離線', cls: 'warning' };
  }
  const v = Number(wm2);
  if (v < 20) return { label: '夜間／微弱日照', cls: 'healthy' };
  if (v < 200) return { label: '低日照（陰天或清晨／傍晚）', cls: 'healthy' };
  if (v < 500) return { label: '中度日照（多雲／斜射）', cls: 'healthy' };
  if (v < 800) return { label: '良好日照（晴朗發電佳）', cls: 'healthy' };
  return { label: '強日照（高發電尖峰）', cls: 'warning' };
}

function updatePyranometerSummaryUI() {
  const pyra = state.pyranometer;
  const kpiEl = document.getElementById('kpi-pyranometer');
  const sumEl = document.getElementById('pyranometer-summary');
  const sepvIrrEl = document.getElementById('val-sepv-irradiance');
  const jumpBtn = document.getElementById('btn-jump-pyranometer');

  const hasVal = pyra && pyra.irradianceWm2 !== null && pyra.irradianceWm2 !== undefined && Number.isFinite(Number(pyra.irradianceWm2));
  const valText = hasVal ? `${Math.round(Number(pyra.irradianceWm2)).toLocaleString()} W/m²` : '-- W/m²';
  const timeText = pyra?.rawTime || pyra?.updatedAt || '--';

  if (sumEl) sumEl.textContent = valText;
  if (kpiEl) {
    kpiEl.title = hasVal
      ? `SunEdge PV 工程模式日照計 (hid=${pyra.hid || '289'})｜日射量 ${valText}｜更新：${pyra.updatedAt || timeText}`
      : 'SunEdge PV 工程模式日照計 (hid=289) 即時日射量';
  }
  if (sepvIrrEl) {
    sepvIrrEl.textContent = hasVal
      ? `${valText}（${timeText} · hid=${pyra.hid || '289'}）`
      : '尚無日照計數據';
  }
  if (jumpBtn) {
    jumpBtn.textContent = `🔆 SEPV 日照計（${valText}）`;
  }
}

function setDetailPanelCollapsed(collapsed) {
  const panel = document.getElementById('detail-panel');
  const reopenBtn = document.getElementById('btn-reopen-detail');
  if (panel) panel.classList.toggle('collapsed', collapsed);
  if (reopenBtn) reopenBtn.classList.toggle('hidden', !collapsed);
}

function updateAllVisuals(options = {}) {
  const { skipDetailPanel = false } = options;
  let cCrit = 0, cWarn = 0, cHealthy = 0;

  state.stations.forEach((station) => {
    const m = getStationMetrics(station);
    if (station.isCoreFive) {
      if (m.status === 'critical') cCrit++;
      else if (m.status === 'warning') cWarn++;
      else if (m.status === 'healthy') cHealthy++;
    }

    station.sensors.forEach((sensor, sensorIdx) => {
      const vis = stationVisuals.get(`${station.id}_${sensorIdx}`);
      if (!vis) return;

      const sm = getSingleSensorMetrics(sensor);
      const visible = state.showSoilSensors && (station.isCoreFive || state.showControlGroup);
      vis.group.visible = visible;
      vis.label.visible = visible && state.showLabels;

      const hex = statusToHex(sm.status);
      vis.baseRing.material.color.setHex(hex);
      vis.beaconMat.color.setHex(hex);
      vis.beaconMat.emissive.setHex(hex);
      vis.beaconMat.emissiveIntensity = sm.valid ? 0.82 : 0.2;
      vis.pulseRing.material.color.setHex(hex);
      vis.beamMat.color.setHex(hex);

      // 只有「有效且缺水／偏乾」才顯示顯眼警示光柱與波紋；離線感測器絕不誤報紅光
      vis.pulseRing.visible = sm.valid && sm.status !== 'healthy';
      vis.beam.visible = sm.valid && sm.status === 'critical';

      vis.div.className = `label-3d ${sm.status}`;
      const posTag = station.isCoreFive ? (isBackSensor(station, sensorIdx) ? '+25m' : '原位') : (sensorIdx === 0 ? '探頭1' : '探頭2');
      const shortName = sensor.name.replace(/^狼尾草土壤|^樹薯土壤|^樹薯對照組土壤/, '') || `${sensorIdx + 1}號`;

      if (!sm.valid) {
        vis.div.innerHTML = `
          <div class="l-title">📡 ${station.id} ${shortName} (${posTag})</div>
          <div class="l-val">離線</div>
          <div class="l-sub">無有效數值</div>
        `;
      } else {
        const icon = sm.status === 'critical' ? '🚨' : (sm.status === 'warning' ? '⚠️' : '✅');
        const valStr = state.metricMode === 'ec' ? sm.displayValue.toFixed(2) : sm.displayValue.toFixed(1);
        const subText = (state.metricMode === 'minMoisture' || state.metricMode === 'avgMoisture')
          ? `${posTag} · ${sm.statusLabel}`
          : `${posTag} · 土濕 ${sm.moisture.toFixed(1)}%`;

        vis.div.innerHTML = `
          <div class="l-title">${icon} ${station.id} ${shortName}</div>
          <div class="l-val">${valStr} ${sm.unit}</div>
          <div class="l-sub">${subText}</div>
        `;
      }
    });
  });

  // 切換對照組與 B1 氣象站可見性（偵測器隱藏時一併隱藏氣象與光度立桿）
  envVisuals.forEach(item => {
    if (item.isControlOnly) {
      const showEnv = state.showSoilSensors && state.showControlGroup;
      item.group.visible = showEnv;
      if (item.label) item.label.visible = showEnv && state.showLabels;
    } else if (item.label) {
      item.label.visible = state.showLabels;
    }
  });

  // 隱藏土壤偵測器時，同步隱藏地面紅色補水熱區與底部圖例，讓太陽能模組檢視完全乾淨無遮擋
  if (heatmapMesh) {
    heatmapMesh.visible = state.showSoilSensors;
  }
  const legendBar = document.querySelector('.legend-bar');
  if (legendBar) {
    legendBar.classList.toggle('hidden', !state.showSoilSensors);
  }

  // 更新頂部 KPI
  document.getElementById('count-critical').textContent = `${cCrit} 區`;
  document.getElementById('count-warning').textContent = `${cWarn} 區`;
  document.getElementById('count-healthy').textContent = `${cHealthy} 區`;

  updateEnvHeaderAndLabels();
  redrawHeatmap();
  renderStationList();
  if (!skipDetailPanel) {
    if (state.selectedTrackerKey) {
      renderTrackerDetailPanel(state.selectedTrackerKey);
    } else if (state.selectedPyranometer) {
      selectPyranometer();
    } else if (!state.showSoilSensors) {
      setDetailPanelCollapsed(true);
    } else if (state.selectedEnvId) {
      selectEnvStation(state.selectedEnvId, false);
    } else {
      renderDetailPanel();
    }
  }
  updateLegendUI();
  applyTrackersTo3D();
}

// ============================================================
// 7. 真實 NOAA 太陽天文位置 + NREL 單軸追日／逆追蹤演算法
//    座標：23.610300627951755°N, 120.45784779034716°E (UTC+8)
//    場景座標軸：+X = 東(右)、-X = 西(左)、-Z = 北(上)、+Z = 南(下)、+Y = 上
// ============================================================
function getDayOfYear(dateStr) {
  const [y, m, d] = (dateStr || '2026-12-07').split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 12) - 1, d || 7));
  const start = new Date(Date.UTC(y || 2026, 0, 0));
  return Math.floor((dt - start) / 86400000);
}

function calcSolarPosition(dateStr, localHour) {
  const doy = getDayOfYear(dateStr);
  const latRad = THREE.MathUtils.degToRad(SITE_GPS.lat);

  // NOAA 簡化分數年角 γ (radians)
  const gamma = (2 * Math.PI / 365) * (doy - 1 + (localHour - 12) / 24);

  // 均時差 Equation of Time (分鐘)
  const eqTime = 229.18 * (
    0.000075
    + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma)
  );

  // 太陽赤緯 Declination (radians)
  const decl =
    0.006918
    - 0.399912 * Math.cos(gamma)
    + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma)
    + 0.00148 * Math.sin(3 * gamma);

  // 真太陽時與時角 Hour Angle (度：上午負、下午正)
  const timeOffsetMin = eqTime + 4 * SITE_GPS.lon - 60 * SITE_GPS.tzOffset;
  const tstMin = localHour * 60 + timeOffsetMin;
  const haDeg = (tstMin / 4) - 180;
  const haRad = THREE.MathUtils.degToRad(haDeg);

  // 天頂角與太陽仰角 Elevation
  const cosZenith = Math.max(-1, Math.min(1,
    Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(haRad)
  ));
  const zenithRad = Math.acos(cosZenith);
  const elevRad = Math.PI / 2 - zenithRad;
  const elevDeg = THREE.MathUtils.radToDeg(elevRad);

  // 太陽方位角 Azimuth（正北=0°、正東=90°、正南=180°、正西=270°）
  const sinZenith = Math.max(1e-6, Math.sin(zenithRad));
  const cosAz = Math.max(-1, Math.min(1,
    (Math.sin(decl) - Math.sin(latRad) * cosZenith) / (Math.cos(latRad) * sinZenith)
  ));
  let azimDeg = THREE.MathUtils.radToDeg(Math.acos(cosAz));
  if (haDeg > 0) azimDeg = 360 - azimDeg;
  const azimRad = THREE.MathUtils.degToRad(azimDeg);

  // 轉為 Three.js 單位向量（+X=東、+Y=上、+Z=南、-Z=北）
  const sx = Math.cos(elevRad) * Math.sin(azimRad);
  const sy = Math.sin(elevRad);
  const sz = -Math.cos(elevRad) * Math.cos(azimRad);

  // 日出與日落時刻估算（含大氣折射 90.833°）
  const cosHaSR = Math.max(-1, Math.min(1,
    (Math.cos(THREE.MathUtils.degToRad(90.833)) / (Math.cos(latRad) * Math.cos(decl))) - Math.tan(latRad) * Math.tan(decl)
  ));
  const haSRDeg = THREE.MathUtils.radToDeg(Math.acos(cosHaSR));
  const solarNoonHour = (720 - 4 * SITE_GPS.lon - eqTime + 60 * SITE_GPS.tzOffset) / 60;
  const sunriseHour = solarNoonHour - haSRDeg / 15;
  const sunsetHour = solarNoonHour + haSRDeg / 15;

  return { elevDeg, azimDeg, sx, sy, sz, sunriseHour, sunsetHour, solarNoonHour };
}

function formatHour(h) {
  const totalMin = Math.round(h * 60);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function azimuthToCompass(az) {
  const dirs = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
  return dirs[Math.round(az / 45) % 8];
}

function rebuildSolarArc() {
  if (!sunArcLine) return;
  const arcRadius = 74;
  const pts = [];
  for (let h = 4.5; h <= 19.5; h += 0.1) {
    const sol = calcSolarPosition(state.solarDate, h);
    if (sol.elevDeg >= 0) {
      pts.push(new THREE.Vector3(sol.sx * arcRadius, sol.sy * arcRadius, sol.sz * arcRadius));
    }
  }
  sunArcLine.geometry.dispose();
  sunArcLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
}

function updateSunAndTrackers() {
  const sol = calcSolarPosition(state.solarDate, state.sunHour);
  const lightRadius = 125;
  const orbRadius = 74;

  const isDay = sol.elevDeg > 0.5;
  if (isDay) {
    sunLight.position.set(sol.sx * lightRadius, sol.sy * lightRadius, sol.sz * lightRadius);
    const sunStrength = Math.min(1, Math.sin(THREE.MathUtils.degToRad(sol.elevDeg)) * 1.45 + 0.25);
    sunLight.intensity = 2.1 * sunStrength;
    hemiLight.intensity = 0.85 + 0.3 * sunStrength;
    // 清晨／黃昏偏暖橘色、正午偏明亮日光白
    sunLight.color.setHSL(0.11, Math.max(0.05, 0.45 - sol.elevDeg / 70), 0.98);

    const orbPos = new THREE.Vector3(sol.sx * orbRadius, sol.sy * orbRadius, sol.sz * orbRadius);
    sunSphere.position.copy(orbPos);
    sunSphere.visible = true;

    sunRayLine.geometry.setFromPoints([orbPos, new THREE.Vector3(0, 2.5, 0)]);
    sunRayLine.visible = true;
    scene.background.setHex(0xcceaff);
  } else {
    // 夜間／日出前／日落後（維持柔和晴朗清晨天空色）
    sunLight.position.set(0, 40, 20);
    sunLight.intensity = 0.85;
    hemiLight.intensity = 0.85;
    sunSphere.visible = false;
    sunRayLine.visible = false;
    scene.background.setHex(0xdbeafe);
  }

  // 計算真實水平南北軸單軸追日傾角（正值＝朝東/右，負值＝朝西/左）
  let trackerDeg = 0;
  let modeText = '夜間水平停放（0°）';

  if (isDay) {
    const idealRad = Math.atan2(sol.sx, sol.sy); // 垂直於南北轉軸的真實太陽入射投影角
    const idealDeg = THREE.MathUtils.radToDeg(idealRad);
    let targetDeg = idealDeg;

    if (state.backtracking && Math.cos(idealRad) < TRACKER_GCR) {
      // NREL Backtracking 逆追蹤演算法：低仰角時自動回平，避免前排遮擋後排
      const ratio = Math.max(-1, Math.min(1, Math.cos(idealRad) / TRACKER_GCR));
      const corrDeg = THREE.MathUtils.radToDeg(Math.acos(ratio));
      targetDeg = idealDeg - Math.sign(idealDeg) * corrDeg;
      modeText = '逆追蹤防遮蔭（Backtracking）';
    } else {
      modeText = Math.abs(idealDeg) > MAX_TILT_DEG
        ? `達機械最大傾角（±${MAX_TILT_DEG}°）`
        : '正常即時追日';
    }

    trackerDeg = Math.max(-MAX_TILT_DEG, Math.min(MAX_TILT_DEG, targetDeg));
  }

  // Three.js 右手定則繞 +Z 軸：rotation.z < 0 面板法線朝 +X（東/右）；rotation.z > 0 朝 -X（西/左）
  if (state.trackerSourceMode === 'solar') {
    const tiltRad = THREE.MathUtils.degToRad(-trackerDeg);
    trackerPivots.forEach(p => { p.rotation.z = tiltRad; });
  } else {
    applyTrackersTo3D();
  }

  // 更新左側天文與追日讀數
  const timeStr = formatHour(state.sunHour);
  let dirLabel = '水平 0°';
  if (Math.abs(trackerDeg) >= 0.5) {
    dirLabel = trackerDeg > 0
      ? `朝東 ${trackerDeg.toFixed(1)}°`
      : `朝西 ${Math.abs(trackerDeg).toFixed(1)}°`;
  }
  const elSunHour = document.getElementById('val-sun-hour');
  if (elSunHour) elSunHour.textContent = `${timeStr}（${dirLabel}）`;
  const elSunTimes = document.getElementById('val-sun-times');
  if (elSunTimes) elSunTimes.textContent = `${formatHour(sol.sunriseHour)} ～ ${formatHour(sol.sunsetHour)}`;
  const elSunPos = document.getElementById('val-sun-pos');
  if (elSunPos) {
    elSunPos.textContent = isDay
      ? `仰角 ${sol.elevDeg.toFixed(1)}° ｜ 方位 ${sol.azimDeg.toFixed(0)}°（${azimuthToCompass(sol.azimDeg)}）`
      : `地平線下（${sol.elevDeg.toFixed(1)}°）`;
  }
  const elMode = document.getElementById('val-tracker-mode');
  if (elMode) elMode.textContent = modeText;
}

// ============================================================
// 7B. SEPV 154 座追日器角度換算、異常偵測、3D 套用與批次匯入解析
// ============================================================
function loadTrackersFromSnapshot(snapshot) {
  trackerValues.clear();
  if (!snapshot) return;
  const ctrls = snapshot.controllers || {};
  const flat = snapshot.trackers || {};

  trackerRegistry.forEach((entry, key) => {
    let raw = 0;
    let current = 0;
    let time = snapshot.capturedAt || '';
    if (flat[key] !== undefined) {
      const f = flat[key];
      raw = typeof f === 'number' ? f : Number(f.raw || 0);
      current = typeof f === 'object' ? Number(f.current || 0) : 0;
      time = (typeof f === 'object' && f.time) ? f.time : time;
    } else if (ctrls[entry.pvKey]) {
      const cObj = ctrls[entry.pvKey];
      raw = Number(cObj.angles?.[entry.ch] || 0);
      current = Number(cObj.currents?.[entry.ch] || 0);
      time = cObj.time || time;
    }
    trackerValues.set(key, { raw, current, time });
  });
}

// 將現場原始值（如 22530、13500、18000）依 ÷100 換算為實際角度（180° = 水平 0°，>180° 朝西，<180° 朝東）
function computeTrackerTilt(rawVal) {
  const raw = Number(rawVal) || 0;
  const deg100Abs = raw / 100;         // 22530 -> 225.30°, 13500 -> 135.00°
  const deg180East = 180 - deg100Abs;  // 13500 -> +45.00°(東), 22530 -> -45.30°(西)
  const appliedEastDeg = raw === 0 ? 0 : Math.max(-65, Math.min(65, deg180East));

  const dirTxt = Math.abs(appliedEastDeg) < 0.05 ? '水平' : (appliedEastDeg > 0 ? '朝東' : '朝西');
  const tiltAbsStr = Math.abs(appliedEastDeg).toFixed(2);
  let shortLabel = `${deg100Abs.toFixed(2)}°`;
  let detailLabel = `${deg100Abs.toFixed(2)}°（${dirTxt} ${tiltAbsStr}°）`;

  if (state.angleScaleMode === 'offset180') {
    shortLabel = Math.abs(appliedEastDeg) < 0.05 ? '水平 0°' : `${dirTxt}${Math.abs(appliedEastDeg).toFixed(1)}°`;
    detailLabel = `${dirTxt} ${tiltAbsStr}°（${deg100Abs.toFixed(2)}°）`;
  }

  return { raw, deg100Abs, deg180East, appliedEastDeg, shortLabel, detailLabel };
}

// 將使用者輸入的數字（如 22530、225.3、135、或相對傾角 ±45）正規化為現場五位數原始值（×100）
function normalizeInputToRaw(numVal) {
  const n = Number(numVal);
  if (!Number.isFinite(n)) return null;
  if (Math.abs(n) >= 1000) return Math.round(n);
  // 90 ~ 270 視為 ÷100 後的絕對角度（例如 225.3 -> 22530、135 -> 13500、180 -> 18000）
  if (n >= 90 && n <= 270) return Math.round(n * 100);
  // -65 ~ +65 視為相對 180° 水平面的傾角（正=朝西、負=朝東；0=18000）
  return Math.round((180 + n) * 100);
}

function applyTrackersTo3D() {
  if (!trackerRegistry.size) return;

  // 若處於天文模擬模式，僅隱藏追日異常標籤與重置發光
  if (state.trackerSourceMode === 'solar') {
    trackerRegistry.forEach((entry) => {
      const isSelected = state.selectedTrackerKey === entry.key;
      entry.panelMat.color.setHex(isSelected ? 0xe0f2fe : 0xffffff);
      entry.panelMat.emissive.setHex(isSelected ? 0x0284c7 : 0x000000);
      entry.panelMat.emissiveIntensity = isSelected ? 0.65 : 0;
      entry.labelObj.visible = isSelected && state.showLabels;
      if (isSelected) {
        entry.labelDiv.className = 'label-3d tracker-label selected-tracker';
        entry.labelDiv.innerHTML = `<div class="l-title">☀️ ${entry.key} (${entry.pnpg})</div><div class="l-sub">天文模擬模式</div>`;
      }
    });
    lastZoneStats.clear();
    updateSepvTelemetryUI();
    return;
  }

  // 依四大獨立追日分區（1-9 / 10-15 / 16-18 / 19-20）分別計算各區中位數與異常
  const zoneBuckets = new Map();
  TRACKER_ZONES.forEach((z) => zoneBuckets.set(z.id, []));
  trackerRegistry.forEach((entry, key) => {
    const v = trackerValues.get(key) || { raw: 0, current: 0, time: '' };
    const list = zoneBuckets.get(entry.zoneId);
    if (list) list.push({ entry, valObj: v });
  });

  // VEH-A / VEH-B / CLEAN 預設即為交錯姿態，不視為異常警示
  const isAlternatingPreset = ['vehA', 'vehB', 'clean'].includes(state.trackerPreset);
  const threshRaw = Math.round(state.anomalyThresholdDeg * 100);
  const severeRaw = Math.max(1350, Math.round(threshRaw * 1.5));

  lastZoneStats.clear();

  TRACKER_ZONES.forEach((z) => {
    const items = zoneBuckets.get(z.id) || [];
    const validRaws = items.map(it => it.valObj.raw).filter(r => Number.isFinite(r) && r > 0).sort((a, b) => a - b);
    const medianRaw = validRaws.length ? validRaws[Math.floor(validRaws.length / 2)] : 0;
    const minRaw = validRaws.length ? validRaws[0] : 0;
    const maxRaw = validRaws.length ? validRaws[validRaws.length - 1] : 0;
    const anomalies = [];

    items.forEach(({ entry, valObj }) => {
      const tilt = computeTrackerTilt(valObj.raw);
      entry.pivot.rotation.z = THREE.MathUtils.degToRad(-tilt.appliedEastDeg);

      const signedDiffRaw = valObj.raw - medianRaw;
      const diffRaw = Math.abs(signedDiffRaw);
      const diffPct = (diffRaw / 9000) * 100; // 佔全行程 90° (9000) 百分比
      const isOverCurrent = Number(valObj.current || 0) >= 40;
      const isAnomaly = !isAlternatingPreset && validRaws.length > 0 && (valObj.raw === 0 || diffRaw >= threshRaw);
      const isSevere = isAnomaly && (valObj.raw === 0 || diffRaw >= severeRaw);
      const isSelected = state.selectedTrackerKey === entry.key;

      if (isAnomaly) {
        anomalies.push({ entry, valObj, tilt, diffRaw, signedDiffRaw, diffPct, isSevere, isOverCurrent });
      }

      // 視覺高亮：選取為青藍光、異常追日器統一改為高對比亮黃色（與底層紅色缺水熱區清楚區隔）
      if (isSelected) {
        entry.panelMat.color.setHex(0xe0f2fe);
        entry.panelMat.emissive.setHex(0x0ea5e9);
        entry.panelMat.emissiveIntensity = 0.72;
      } else if (isSevere) {
        entry.panelMat.color.setHex(0xfef08a);
        entry.panelMat.emissive.setHex(0xfacc15);
        entry.panelMat.emissiveIntensity = 0.92;
      } else if (isAnomaly) {
        entry.panelMat.color.setHex(0xfef9c3);
        entry.panelMat.emissive.setHex(0xeab308);
        entry.panelMat.emissiveIntensity = 0.75;
      } else {
        entry.panelMat.color.setHex(0xffffff);
        entry.panelMat.emissive.setHex(0x000000);
        entry.panelMat.emissiveIntensity = 0;
      }

      entry.panelMat.opacity = state.panelOpacity;
      entry.panelMat.visible = state.panelOpacity > 0.01;

      // 點選模組時不再於 3D 面板上方跳出遮擋視線的浮動卡片，完整資訊統一顯示於右側詳細面板；
      // 只有主動勾選「3D 浮動顯示全部異常座標籤」時才於 3D 中顯示異常標籤
      const showLbl = state.showLabels && isAnomaly && state.showTrackerAnomalyLabels;
      entry.labelObj.visible = showLbl;
      if (showLbl) {
        const cls = isSelected
          ? 'selected-tracker'
          : (isSevere ? 'severe-tracker' : '');
        entry.labelDiv.className = `label-3d tracker-label ${cls}`;
        const diffSign = signedDiffRaw >= 0 ? '+' : '-';
        const curBadge = isOverCurrent ? ` ⚡I=${valObj.current}` : '';
        entry.labelDiv.innerHTML = `
          <div class="l-title">${isSevere ? '🚨' : (isAnomaly ? '⚠️' : '☀️')} 第${entry.col}排 ${entry.slaveId} · ${entry.key}</div>
          <div class="l-val">${tilt.shortLabel}${curBadge}</div>
          <div class="l-sub">${z.name} 偏${diffSign}${(diffRaw / 100).toFixed(1)}° (${diffPct.toFixed(1)}%)</div>
        `;
      }
    });

    anomalies.sort((a, b) => b.diffRaw - a.diffRaw);
    lastZoneStats.set(z.id, {
      zone: z,
      count: items.length,
      medianRaw,
      minRaw,
      maxRaw,
      anomalies
    });
  });

  updateSepvTelemetryUI();
}

function flyToTrackerZone(zoneId) {
  const z = TRACKER_ZONES.find(item => item.id === zoneId);
  if (!z) return;
  const cx = (colToX(z.minCol) + colToX(z.maxCol)) / 2;
  const span = Math.abs(colToX(z.minCol) - colToX(z.maxCol));
  const dist = Math.max(36, span * 1.45 + 24);
  flyCameraTo(new THREE.Vector3(cx + 6, dist * 0.78, dist * 0.82), new THREE.Vector3(cx, 1.5, 0));
}

function updateSepvTelemetryUI() {
  const capEl = document.getElementById('tracker-captured-time');
  const timeEl = document.getElementById('val-sepv-time');
  const sumEl = document.getElementById('val-sepv-summary');
  const windEl = document.getElementById('val-sepv-wind');
  const badgeEl = document.getElementById('tracker-mode-badge');
  const srcEl = document.getElementById('val-sepv-source');

  const presetNames = {
    live: 'SEPV 現場實測',
    vehA: '工程 VEH-A (135°/225°)',
    vehB: '工程 VEH-B (225°/135°)',
    clean: '工程 CLEAN (190°/170°)',
    flat: '全場水平 0°',
    custom: '使用者自訂數值'
  };

  if (badgeEl) {
    badgeEl.textContent = state.trackerSourceMode === 'solar'
      ? '天文模擬'
      : (presetNames[state.trackerPreset] || 'SEPV 實測');
  }
  if (srcEl) {
    srcEl.textContent = state.trackerPreset === 'live'
      ? 'SEPV 大林 (hid=2799)'
      : (presetNames[state.trackerPreset] || '自訂數值');
  }

  const ts = rawTrackerSnapshot?.capturedAt || '--';
  if (capEl) capEl.textContent = state.trackerPreset === 'custom' ? '自訂套用中' : ts;
  if (timeEl) timeEl.textContent = `${ts}（6 區 / ${trackerRegistry.size} 座）`;

  let totalAnom = 0;
  const zoneMedTexts = [];
  TRACKER_ZONES.forEach((z) => {
    const st = lastZoneStats.get(z.id);
    if (!st) return;
    totalAnom += st.anomalies.length;
    const t = computeTrackerTilt(st.medianRaw);
    zoneMedTexts.push(`${z.id}:${t.shortLabel}`);
  });

  if (sumEl && zoneMedTexts.length) {
    sumEl.textContent = zoneMedTexts.join(' · ');
  }

  if (windEl) {
    const ws = rawTrackerSnapshot?.windSpeedMs;
    const wsTxt = (ws !== null && ws !== undefined) ? `風速 ${ws} m/s` : '自動模式 (Code 81)';
    const anTxt = totalAnom ? `｜⚠️ 分區異常 ${totalAnom} 座` : '｜✅ 六區皆正常';
    windEl.textContent = `${wsTxt}${anTxt}`;
  }

  const panelEl = document.getElementById('tracker-zone-panel');
  if (!panelEl) return;
  panelEl.innerHTML = '';
  if (state.trackerSourceMode !== 'sepv') return;

  TRACKER_ZONES.forEach((z) => {
    const st = lastZoneStats.get(z.id);
    if (!st) return;
    const medTilt = computeTrackerTilt(st.medianRaw);
    const hasAnom = st.anomalies.length > 0;
    const hasSevere = st.anomalies.some(a => a.isSevere);

    const card = document.createElement('div');
    card.className = `zone-card ${hasSevere ? 'has-severe' : (hasAnom ? 'has-anomaly' : '')}`;

    const badgeCls = hasSevere ? 'severe' : (hasAnom ? 'warn' : 'ok');
    const badgeTxt = hasAnom ? `⚠️ ${st.anomalies.length} 座異常` : '✅ 全區正常';

    const head = document.createElement('div');
    head.className = 'zone-card-head';
    head.title = `點選飛往 ${z.name}（${z.label} · ${z.slavesLabel}）`;
    head.innerHTML = `
      <div class="zone-card-title">
        <span class="zone-dot" style="background:${z.color}"></span>
        <span>${z.name}（${z.label} · ${z.slavesLabel}）</span>
      </div>
      <span class="zone-badge ${badgeCls}">${badgeTxt}</span>
    `;
    head.addEventListener('click', () => flyToTrackerZone(z.id));
    card.appendChild(head);

    const meta = document.createElement('div');
    meta.className = 'zone-card-meta';
    meta.innerHTML = `<span>基準：<b>${medTilt.shortLabel}</b> (${st.medianRaw})</span><span>${st.count} 座</span>`;
    card.appendChild(meta);

    if (hasAnom) {
      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'zone-anomaly-chips';
      st.anomalies.forEach(({ entry, valObj, tilt, diffRaw, signedDiffRaw, diffPct, isSevere, isOverCurrent }) => {
        const chip = document.createElement('button');
        chip.className = `anomaly-chip ${isSevere ? 'severe-chip' : ''}`;
        const sign = signedDiffRaw >= 0 ? '+' : '-';
        const curFlag = isOverCurrent ? ` ⚡I=${valObj.current}` : '';
        chip.textContent = `第${entry.col}排 ${entry.slaveId} (${entry.key}) ${tilt.shortLabel} [${sign}${(diffRaw / 100).toFixed(1)}° / ${diffPct.toFixed(1)}%]${curFlag}`;
        chip.title = `飛往第 ${entry.col} 排 ${entry.slaveId}（${entry.key}），原始值 ${valObj.raw}，與 ${z.name} 基準 ${st.medianRaw} 相差 ${(diffRaw / 100).toFixed(2)}°（佔全行程 ${diffPct.toFixed(1)}%）`;
        chip.addEventListener('click', () => selectTracker(entry.key, true));
        chipsWrap.appendChild(chip);
      });
      card.appendChild(chipsWrap);
    }

    panelEl.appendChild(card);
  });
}

function applyTrackerPreset(preset) {
  state.trackerSourceMode = 'sepv';
  state.trackerPreset = preset;

  if (preset === 'live') {
    loadTrackersFromSnapshot(rawTrackerSnapshot);
  } else if (preset === 'flat') {
    trackerRegistry.forEach((_, key) => {
      const prev = trackerValues.get(key) || { current: 0, time: '' };
      trackerValues.set(key, { ...prev, raw: 18000 });
    });
  } else if (preset === 'vehA' || preset === 'vehB' || preset === 'clean') {
    trackerRegistry.forEach((entry, key) => {
      const deg = preset === 'vehA' ? entry.vehADeg : (preset === 'vehB' ? entry.vehBDeg : entry.cleanDeg);
      const prev = trackerValues.get(key) || { current: 0, time: '' };
      trackerValues.set(key, { ...prev, raw: Math.round(deg * 100) });
    });
  }

  syncTrackerModeButtons();
  applyTrackersTo3D();
  if (state.selectedTrackerKey) renderTrackerDetailPanel(state.selectedTrackerKey);
}

function setAngleScaleMode(mode, rerender = true) {
  state.angleScaleMode = mode;
  document.querySelectorAll('#angle-scale-mode .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.scale === mode);
  });
  updateQuickApplyPreview();
  if (rerender) {
    applyTrackersTo3D();
    if (state.selectedTrackerKey) renderTrackerDetailPanel(state.selectedTrackerKey);
  }
}

function syncTrackerModeButtons() {
  document.querySelectorAll('#tracker-source-mode .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.source === state.trackerSourceMode);
  });
  document.getElementById('sepv-controls')?.classList.toggle('hidden', state.trackerSourceMode !== 'sepv');
  document.getElementById('solar-sim-controls')?.classList.toggle('hidden', state.trackerSourceMode !== 'solar');
  document.querySelectorAll('.preset-grid .btn-chip[data-preset]').forEach(b => {
    b.classList.toggle('active-preset', b.dataset.preset === state.trackerPreset);
  });
}

function selectTracker(trackerKey, shouldFly = false) {
  const entry = trackerRegistry.get(trackerKey);
  if (!entry) return;
  state.selectedTrackerKey = trackerKey;
  state.selectedStationId = null;
  state.selectedEnvId = null;
  state.selectedPyranometer = false;
  renderStationList();
  applyTrackersTo3D();
  renderTrackerDetailPanel(trackerKey);

  if (shouldFly) {
    const p = entry.worldPos;
    flyCameraTo(new THREE.Vector3(p.x + 10, 17, p.z + 17), new THREE.Vector3(p.x, 2.5, p.z));
  }
}

function renderTrackerDetailPanel(trackerKey) {
  const entry = trackerRegistry.get(trackerKey);
  if (!entry) return;
  const valObj = trackerValues.get(trackerKey) || { raw: 0, current: 0, time: '' };
  const tilt = computeTrackerTilt(valObj.raw);

  setDetailPanelCollapsed(false);
  document.getElementById('detail-title').textContent = `☀️ 第 ${entry.col} 排 ${entry.slaveId} ｜ ${entry.key}`;

  const masterInfo = trackerMapping?.masters?.find(m => m.id === entry.master);
  const zStat = lastZoneStats.get(entry.zoneId);
  const zMedRaw = zStat?.medianRaw ?? 0;
  const zDiffDeg = zMedRaw ? (valObj.raw - zMedRaw) / 100 : 0;
  const zDiffPct = (Math.abs(zDiffDeg) / 90) * 100;
  const isOverCurrent = Number(valObj.current || 0) >= 40;
  const isAnom = zStat && (valObj.raw === 0 || Math.abs(zDiffDeg) >= state.anomalyThresholdDeg);
  const isSevere = isAnom && (valObj.raw === 0 || Math.abs(zDiffDeg) >= Math.max(13.5, state.anomalyThresholdDeg * 1.5));
  const statusCls = isSevere ? 'critical' : (isAnom ? 'warning' : 'healthy');
  const diffStr = `${zDiffDeg >= 0 ? '+' : ''}${zDiffDeg.toFixed(2)}° / ${zDiffPct.toFixed(1)}%`;
  const curWarnHtml = isOverCurrent
    ? `<br/>⚡ <b>高電流警示</b>：最大電流達 <b>${valObj.current}</b>（正常多為 0～25），建議檢查機構是否卡滯`
    : '';

  const noteHtml = entry.note
    ? `<div class="advice-box warning" style="margin-bottom:8px;">🛠 <b>現場檢修紀錄</b>：${entry.note}</div>`
    : '';

  document.getElementById('detail-content').innerHTML = `
    <div class="advice-box ${statusCls}" id="td-advice">
      <span id="td-icon">${isSevere ? '🚨' : (isAnom ? '⚠️' : '✅')}</span> <b>第 ${entry.col} 排 ${entry.slaveId}</b>（${entry.key} · 從控 ${entry.pnpg} 第 ${entry.channelOrder}/${entry.channelTotal} 通道）<br/>
      所屬分區：<b>${entry.zoneName}</b> ｜ 主控 <b>${entry.master}</b><br/>
      目前套用：<b id="td-applied">${tilt.detailLabel}</b><br/>
      本區基準：<b>${(zMedRaw / 100).toFixed(2)}°</b>（偏差 <b id="td-diff">${diffStr}</b>）${curWarnHtml}
    </div>
    ${noteHtml}
    <div class="sensor-subcard">
      <div class="sensor-subhead">
        <strong>現場監控數值</strong>
        <span class="ssid-tag">第 ${entry.col} 排 · ${entry.master} (${masterInfo?.addrRange || ''})</span>
      </div>
      <div class="sensor-time" id="td-time">最後更新：${valObj.time || rawTrackerSnapshot?.capturedAt || '--'}</div>
      <div class="sensor-grid">
        <div class="metric-box">
          <span>現場原始值</span>
          <strong id="td-raw" style="color:#0284c7">${valObj.raw}</strong>
        </div>
        <div class="metric-box">
          <span>÷100 絕對角</span>
          <strong id="td-abs" style="color:#b45309">${tilt.deg100Abs.toFixed(2)}°</strong>
        </div>
        <div class="metric-box">
          <span>相對水平傾角</span>
          <strong id="td-rel" style="color:#15803d">${Math.abs(tilt.deg180East) < 0.05 ? '水平 0°' : `${tilt.deg180East > 0 ? '東' : '西'}${Math.abs(tilt.deg180East).toFixed(1)}°`}</strong>
        </div>
      </div>
      <div class="sensor-grid" style="margin-bottom:0">
        <div class="metric-box">
          <span>最大電流</span>
          <strong>${valObj.current ?? 0}</strong>
        </div>
        <div class="metric-box">
          <span>VEH-A / B</span>
          <strong style="font-size:12px">${entry.vehADeg}° / ${entry.vehBDeg}°</strong>
        </div>
        <div class="metric-box">
          <span>CLEAN</span>
          <strong style="font-size:12px">${entry.cleanDeg}°</strong>
        </div>
      </div>
    </div>

    <div class="sensor-subcard">
      <div class="sensor-subhead">
        <strong>🎛 即時調整本座角度</strong>
        <span class="ssid-tag">UID: ${entry.uid}</span>
      </div>
      <div class="tracker-detail-input-row">
        <input type="text" id="single-tracker-raw" class="form-control" value="${valObj.raw}" placeholder="輸入如 22530 或 225.3" />
        <button class="btn btn-primary" id="btn-apply-single-tracker">套用</button>
      </div>
      <div class="slider-group" style="margin-top:8px;margin-bottom:0">
        <div class="slider-label">
          <span>快速拉桿（13500 東45° ～ 22530 西45.3°）</span>
          <strong id="single-slider-val">${valObj.raw}</strong>
        </div>
        <input type="range" id="single-tracker-slider" min="13000" max="23000" step="10" value="${Math.max(13000, Math.min(23000, valObj.raw))}" />
      </div>
    </div>

    <button class="btn btn-water" id="btn-apply-same-col">📐 套用同排（第 ${entry.col} 排）皆為此數值</button>
    <button class="btn btn-ghost" id="btn-tracker-back-live" style="width:100%;margin-top:6px;">↺ 還原全場 SEPV 現場實測數值</button>
  `;

  const rawInput = document.getElementById('single-tracker-raw');
  const rawSlider = document.getElementById('single-tracker-slider');
  const sliderVal = document.getElementById('single-slider-val');

  const commitSingle = (valStr) => {
    const normalized = normalizeInputToRaw(valStr);
    if (normalized === null) {
      showToast('❌ 請輸入有效數值（例如 22530 或 22.53）', true);
      return;
    }
    state.trackerSourceMode = 'sepv';
    state.trackerPreset = 'custom';
    syncTrackerModeButtons();
    const prev = trackerValues.get(trackerKey) || { current: 0, time: '自訂' };
    trackerValues.set(trackerKey, { ...prev, raw: normalized, time: '手動調整' });
    applyTrackersTo3D();
    renderTrackerDetailPanel(trackerKey);
  };

  document.getElementById('btn-apply-single-tracker').addEventListener('click', () => commitSingle(rawInput.value));
  rawInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') commitSingle(rawInput.value); });

  rawSlider.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    rawInput.value = String(v);
    sliderVal.textContent = String(v);
    state.trackerSourceMode = 'sepv';
    state.trackerPreset = 'custom';
    syncTrackerModeButtons();
    const prev = trackerValues.get(trackerKey) || { current: 0, time: '自訂' };
    trackerValues.set(trackerKey, { ...prev, raw: v, time: '手動調整' });
    applyTrackersTo3D();

    // 不重建 DOM，即時就地刷新右側資訊卡數值，確保滑桿拖曳全程流暢不卡住
    const liveTilt = computeTrackerTilt(v);
    const liveStat = lastZoneStats.get(entry.zoneId);
    const liveMed = liveStat?.medianRaw ?? zMedRaw;
    const liveDiffDeg = liveMed ? (v - liveMed) / 100 : 0;
    const liveDiffPct = (Math.abs(liveDiffDeg) / 90) * 100;
    const liveAnom = liveStat && (v === 0 || Math.abs(liveDiffDeg) >= state.anomalyThresholdDeg);
    const liveSev = liveAnom && (v === 0 || Math.abs(liveDiffDeg) >= Math.max(13.5, state.anomalyThresholdDeg * 1.5));

    const elApplied = document.getElementById('td-applied');
    const elDiff = document.getElementById('td-diff');
    const elRaw = document.getElementById('td-raw');
    const elAbs = document.getElementById('td-abs');
    const elRel = document.getElementById('td-rel');
    const elTime = document.getElementById('td-time');
    const elAdvice = document.getElementById('td-advice');
    const elIcon = document.getElementById('td-icon');

    if (elApplied) elApplied.textContent = liveTilt.detailLabel;
    if (elDiff) elDiff.textContent = `${liveDiffDeg >= 0 ? '+' : ''}${liveDiffDeg.toFixed(2)}° / ${liveDiffPct.toFixed(1)}%`;
    if (elRaw) elRaw.textContent = String(v);
    if (elAbs) elAbs.textContent = `${liveTilt.deg100Abs.toFixed(2)}°`;
    if (elRel) elRel.textContent = Math.abs(liveTilt.deg180East) < 0.05 ? '水平 0°' : `${liveTilt.deg180East > 0 ? '東' : '西'}${Math.abs(liveTilt.deg180East).toFixed(1)}°`;
    if (elTime) elTime.textContent = '最後更新：手動調整';
    if (elIcon) elIcon.textContent = liveSev ? '🚨' : (liveAnom ? '⚠️' : '✅');
    if (elAdvice) elAdvice.className = `advice-box ${liveSev ? 'critical' : (liveAnom ? 'warning' : 'healthy')}`;
  });

  document.getElementById('btn-apply-same-col').addEventListener('click', () => {
    const normalized = normalizeInputToRaw(rawInput.value);
    if (normalized === null) return;
    state.trackerSourceMode = 'sepv';
    state.trackerPreset = 'custom';
    syncTrackerModeButtons();
    let count = 0;
    trackerRegistry.forEach((en, k) => {
      if (en.col === entry.col) {
        const prev = trackerValues.get(k) || { current: 0, time: '' };
        trackerValues.set(k, { ...prev, raw: normalized, time: '手動套用' });
        count++;
      }
    });
    applyTrackersTo3D();
    renderTrackerDetailPanel(trackerKey);
    showToast(`✅ 已將第 ${entry.col} 排共 ${count} 座套用為 ${normalized}`);
  });

  document.getElementById('btn-tracker-back-live').addEventListener('click', () => {
    applyTrackerPreset('live');
    showToast('✅ 已還原全場 SEPV 現場實測角度');
  });
}

// 批次解析使用者貼上的 SEPV 工程頁面表格 / 單一數值 / 逐行指定 / JSON
function parseAndApplyTrackerText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) throw new Error('請輸入或貼上數值');

  const updates = new Map();
  const chLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];

  const setByScope = (token, rawNum) => {
    const norm = normalizeInputToRaw(rawNum);
    if (norm === null) return 0;
    const keyUpper = token.trim().toUpperCase().replace(/\s+/g, '');
    let hit = 0;

    // 1. 精確通道：PV1-A / PV1_A / PVControl1-A
    const pvChMatch = keyUpper.match(/^(?:PVCONTROL|PV)(\d+)[-_:]([A-L])$/);
    if (pvChMatch) {
      const k = `PV${Number(pvChMatch[1])}-${pvChMatch[2]}`;
      if (trackerRegistry.has(k)) { updates.set(k, norm); return 1; }
    }

    // 2. 全場：ALL / 全場
    if (keyUpper === 'ALL' || keyUpper === '全場') {
      trackerRegistry.forEach((_, k) => { updates.set(k, norm); hit++; });
      return hit;
    }

    // 3. 六大追日主控分區：M1..M6 / Z1..Z6 / 第1區..第6區
    const zoneMatch = keyUpper.match(/^(?:M|Z|ZONE|第)([1-6])區?$/);
    if (zoneMatch) {
      const mId = `M${zoneMatch[1]}`;
      trackerRegistry.forEach((en, k) => { if (en.zoneId === mId || en.master === mId) { updates.set(k, norm); hit++; } });
      return hit;
    }

    // 4. 排號：COL1..COL20 / 第1排
    const colMatch = keyUpper.match(/^(?:COL|C排|第)(\d+)排?$/);
    if (colMatch) {
      const colNum = Number(colMatch[1]);
      trackerRegistry.forEach((en, k) => { if (en.col === colNum) { updates.set(k, norm); hit++; } });
      return hit;
    }

    // 5. 控制器整組：PV1..PV15 / PVControl1..15
    const pvOnlyMatch = keyUpper.match(/^(?:PVCONTROL|PV)(\d+)$/);
    if (pvOnlyMatch) {
      const pvKey = `PV${Number(pvOnlyMatch[1])}`;
      trackerRegistry.forEach((en, k) => { if (en.pvKey === pvKey) { updates.set(k, norm); hit++; } });
      return hit;
    }

    // 6. PNPG 從控：A-1 / A1 .. F-8 / F8
    const slaveMatch = keyUpper.match(/^([A-F])-?(\d{1,2})$/);
    if (slaveMatch) {
      const sId = `${slaveMatch[1]}${Number(slaveMatch[2])}`;
      trackerRegistry.forEach((en, k) => { if (en.slaveId === sId) { updates.set(k, norm); hit++; } });
      return hit;
    }

    return 0;
  };

  // 格式 1：JSON
  if (text.startsWith('{')) {
    const obj = JSON.parse(text);
    if (obj.controllers) {
      Object.entries(obj.controllers).forEach(([pvKey, cObj]) => {
        const angles = cObj?.angles || {};
        chLetters.forEach(ch => {
          const k = `${pvKey}-${ch}`;
          if (trackerRegistry.has(k) && angles[ch] !== undefined) {
            const norm = normalizeInputToRaw(angles[ch]);
            if (norm !== null) updates.set(k, norm);
          }
        });
      });
    }
    const flatObj = obj.trackers || (!obj.controllers ? obj : null);
    if (flatObj && typeof flatObj === 'object') {
      Object.entries(flatObj).forEach(([k, v]) => {
        const val = typeof v === 'object' && v !== null ? v.raw : v;
        setByScope(k, val);
      });
    }
    if (!updates.size) throw new Error('JSON 中未找到可對應的追日器鍵值（如 PV1-A 或 A-1）');
  } else if (/^-?\d+(?:\.\d+)?$/.test(text)) {
    // 格式 2：單一數值（例如 22530 或 22.53）-> 全場 154 座套用
    setByScope('ALL', Number(text));
  } else {
    // 格式 3：SEPV trk_engineer.aspx 貼上表格 OR 逐行 key=value
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      // 檢查是否為 SEPV 表格列（含 PVControl1..15 與多個欄位）
      const ctrlMatch = line.match(/PVControl(\d+)/i);
      if (ctrlMatch) {
        const pvKey = `PV${Number(ctrlMatch[1])}`;
        // 拆出此列在 PVControlN 之後的所有欄位
        const afterCtrl = line.slice(ctrlMatch.index + ctrlMatch[0].length);
        const tokens = afterCtrl.split(/[\t,\s]+/).filter(Boolean);
        // 找到第一個 >= 1000 的角度數值（跳過 GS_Single, 01, 日期時間, GYear..Tracker_Error）
        let startIdx = -1;
        for (let i = 0; i < tokens.length; i++) {
          if (/^\d{4,5}$/.test(tokens[i]) && Number(tokens[i]) >= 1000) {
            startIdx = i;
            break;
          }
        }
        if (startIdx >= 0) {
          for (let c = 0; c < 12 && (startIdx + c) < tokens.length; c++) {
            const val = Number(tokens[startIdx + c]);
            const k = `${pvKey}-${chLetters[c]}`;
            if (Number.isFinite(val) && trackerRegistry.has(k)) {
              updates.set(k, val);
            }
          }
          continue;
        }
      }

      // 檢查是否為 key=value / key:value / key,value / key value
      const kv = line.match(/^([^\s=:,]+)\s*[=:,\t ]\s*(-?\d+(?:\.\d+)?)$/);
      if (kv) {
        setByScope(kv[1], Number(kv[2]));
      }
    }

    if (!updates.size) {
      throw new Error('未能辨識任何有效追日器數值，請確認格式（例如 22530、PV1-A=22530、A-1=13500 或 SEPV 工程頁面表格）');
    }
  }

  state.trackerSourceMode = 'sepv';
  state.trackerPreset = 'custom';
  syncTrackerModeButtons();
  updates.forEach((rawVal, key) => {
    const prev = trackerValues.get(key) || { current: 0, time: '' };
    trackerValues.set(key, { ...prev, raw: rawVal, time: '自訂套用' });
  });
  applyTrackersTo3D();
  if (state.selectedTrackerKey) renderTrackerDetailPanel(state.selectedTrackerKey);
  return updates.size;
}

function updateQuickApplyPreview() {
  const inputEl = document.getElementById('qa-value');
  const hintEl = document.getElementById('qa-preview-hint');
  if (!inputEl || !hintEl) return;
  const n = Number(inputEl.value.trim());
  if (!Number.isFinite(n)) {
    hintEl.textContent = '請輸入數字，例如 22530（原始值）或 225.3（÷100 角度，180° 為水平 0°）';
    return;
  }
  const raw = normalizeInputToRaw(n);
  const tilt = computeTrackerTilt(raw);
  hintEl.textContent = `輸入 ${inputEl.value.trim()} → 原始值 ${raw} → ÷100 實際套用：${tilt.detailLabel}`;
}

// ============================================================
// 8. 側邊欄與詳情面板渲染
// ============================================================
function renderStationList() {
  const listEl = document.getElementById('station-list');
  listEl.innerHTML = '';

  const visibleStations = state.stations.filter(s => s.isCoreFive || state.showControlGroup);
  // 依缺水緊急程度排序（有效且最乾排最前面，離線排最後）
  const sorted = [...visibleStations].sort((a, b) => {
    const ma = getStationMetrics(a);
    const mb = getStationMetrics(b);
    if (ma.validCount === 0 && mb.validCount > 0) return 1;
    if (mb.validCount === 0 && ma.validCount > 0) return -1;
    return ma.minMoisture - mb.minMoisture;
  });

  sorted.forEach(station => {
    const m = getStationMetrics(station);
    const card = document.createElement('div');
    card.className = `station-card status-${m.status} ${state.selectedStationId === station.id ? 'selected' : ''}`;

    const barPct = m.validCount > 0 ? Math.max(3, Math.min(100, (m.minMoisture / 32) * 100)) : 0;
    const barColor = m.status === 'critical' ? '#ef4444' : (m.status === 'warning' ? '#f59e0b' : (m.status === 'offline' ? '#94a3b8' : '#22c55e'));
    const fmtSensorMoist = (s) => isSensorValid(s) ? `<b>${Number(s.moisture).toFixed(1)}%</b>` : `<span style="color:#64748b">離線</span>`;

    card.innerHTML = `
      <div class="station-top">
        <div class="station-name">
          <span class="zone-tag" style="background:${station.highlightColor}">${station.id}</span>
          <span>${station.groupName}</span>
        </div>
        <span class="status-chip ${m.status}">${m.statusLabel}</span>
      </div>
      <div class="station-metrics">
        <span>💧 土濕：${fmtSensorMoist(station.sensors[0])} / ${fmtSensorMoist(station.sensors[1])}</span>
        <span>🌡 ${m.validCount > 0 ? `${m.avgTemp.toFixed(1)}°C` : '--'}</span>
      </div>
      <div class="station-bar">
        <div class="station-bar-fill" style="width:${barPct}%; background:${barColor}"></div>
      </div>
    `;
    card.addEventListener('click', () => selectStation(station.id, true));
    listEl.appendChild(card);
  });
}

function buildStationAdviceHtml(station, m) {
  const offNote = m.offlineCount > 0
    ? `<br/><span style="font-size:11.5px;opacity:0.88;">📡 另偵測到 ${m.offlineCount} 支感測器離線（讀值 0/0/0），已自動排除以免誤報缺水。</span>`
    : '';
  if (m.status === 'offline') {
    return `📡 <b>本區感測器目前離線</b>：兩支探頭皆無有效回傳數值，請檢修電源或 LoRa 訊號。`;
  }
  if (m.status === 'critical') {
    return `🚨 <b>急需補水警戒</b>：本區有效最低土壤含水率僅 <b>${m.minMoisture.toFixed(1)}%</b>（低於警戒值 ${state.criticalThreshold}%），建議優先開啟本排滴灌／噴灌補水，避免${station.crop}根系缺水受損。${offNote}`;
  }
  if (m.status === 'warning') {
    return `⚠️ <b>建議安排補水</b>：本區有效最低含水率為 <b>${m.minMoisture.toFixed(1)}%</b>（低於建議值 ${state.warningThreshold}%），可安排近期巡檢並適量補水。${offNote}`;
  }
  return `✅ <b>水分狀態良好</b>：本區有效感測點含水率為 <b>${m.minMoisture.toFixed(1)}%</b>，暫無急迫補水需求。${offNote}`;
}

function renderDetailPanel() {
  const station = state.stations.find(s => s.id === state.selectedStationId);
  if (!station) {
    setDetailPanelCollapsed(true);
    return;
  }
  setDetailPanelCollapsed(false);

  const m = getStationMetrics(station);
  document.getElementById('detail-title').textContent = `${station.id} ｜ ${station.groupName}`;
  const advice = buildStationAdviceHtml(station, m);

  const sensorsHtml = station.sensors.map((s, idx) => {
    const valid = isSensorValid(s);
    const posLabel = station.isCoreFive ? (isBackSensor(station, idx) ? '往後 25m' : '原位') : (idx === 0 ? '探頭 1' : '探頭 2');
    const mColor = !valid ? '#64748b' : (s.moisture < state.criticalThreshold ? '#dc2626' : (s.moisture < state.warningThreshold ? '#d97706' : '#15803d'));
    const mText = valid ? `${s.moisture.toFixed(1)}%` : '離線';
    return `
    <div class="sensor-subcard">
      <div class="sensor-subhead">
        <strong>${s.name}</strong>
        <span class="ssid-tag">${posLabel} · ${s.ssid}</span>
      </div>
      <div class="sensor-time">狀態：${valid ? (s.status || '線上') : '離線（無有效數值）'} ｜ 更新：${s.updatedAt}</div>
      <div class="sensor-grid">
        <div class="metric-box">
          <span>土壤濕度</span>
          <strong class="sim-moisture-val" data-idx="${idx}" style="color:${mColor}">${mText}</strong>
        </div>
        <div class="metric-box">
          <span>土壤溫度</span>
          <strong>${valid ? `${s.temp.toFixed(1)}°C` : '--'}</strong>
        </div>
        <div class="metric-box">
          <span>電導率 EC</span>
          <strong>${valid ? s.ec.toFixed(2) : '--'}</strong>
        </div>
      </div>
      <div class="slider-group" style="margin-bottom:0">
        <div class="slider-label">
          <span>模擬調整含水率</span>
          <strong class="sim-slider-readout" data-idx="${idx}">${s.moisture.toFixed(1)}%</strong>
        </div>
        <input type="range" class="sim-moisture-slider" data-idx="${idx}" min="0" max="40" step="0.5" value="${s.moisture}" />
      </div>
    </div>
  `;
  }).join('');

  const linkBtn = station.dashboardUrl
    ? `<a class="btn btn-ghost" style="display:block;text-align:center;text-decoration:none;width:100%;margin-top:6px;" href="${station.dashboardUrl}" target="_blank" rel="noopener noreferrer">🔗 開啟對照組小主機 Pro（${station.hostId || 'tb2952'}）</a>`
    : '';

  document.getElementById('detail-content').innerHTML = `
    <div class="advice-box ${m.status}" id="soil-advice-box">${advice}</div>
    <div style="font-size:12px;color:#475569;margin-bottom:8px;">
      所在位置：<b>${station.isCoreFive ? `第 ${station.col} 排（${station.zoneLabel}）` : station.zoneLabel}</b> ｜ 作物：<b>${station.crop}</b>
    </div>
    ${sensorsHtml}
    <button class="btn btn-water" id="btn-sim-water">💧 模擬對 ${station.id} 區進行一次補水（+12%）</button>
    ${linkBtn}
    <button class="btn btn-ghost" id="btn-reset-one" style="width:100%;margin-top:6px;">↺ 還原全部實測數值</button>
  `;

  document.querySelectorAll('.sim-moisture-slider').forEach(slider => {
    slider.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.idx);
      const val = Number(e.target.value);
      station.sensors[idx].moisture = val;

      // 就地更新數值與警戒色，不重建 DOM，徹底解決滑桿拖動中斷問題
      const valEl = document.querySelector(`.sim-moisture-val[data-idx="${idx}"]`);
      const readEl = document.querySelector(`.sim-slider-readout[data-idx="${idx}"]`);
      const color = val < state.criticalThreshold ? '#dc2626' : (val < state.warningThreshold ? '#d97706' : '#15803d');
      if (valEl) {
        valEl.textContent = `${val.toFixed(1)}%`;
        valEl.style.color = color;
      }
      if (readEl) readEl.textContent = `${val.toFixed(1)}%`;

      const freshM = getStationMetrics(station);
      const advBox = document.getElementById('soil-advice-box');
      if (advBox) {
        advBox.className = `advice-box ${freshM.status}`;
        advBox.innerHTML = buildStationAdviceHtml(station, freshM);
      }

      updateAllVisuals({ skipDetailPanel: true });
    });
  });

  document.getElementById('btn-sim-water').addEventListener('click', () => {
    station.sensors.forEach(s => {
      s.moisture = Math.min(35, Number((s.moisture + 12).toFixed(1)));
    });
    updateAllVisuals();
  });

  document.getElementById('btn-reset-one').addEventListener('click', resetToSnapshot);
}

function updateLegendUI() {
  const titleEl = document.getElementById('legend-title');
  const gradEl = document.getElementById('legend-gradient');
  const ticksEl = document.getElementById('legend-ticks');

  if (state.metricMode === 'temp') {
    titleEl.textContent = '土壤溫度分佈熱區（°C）';
    gradEl.style.background = 'linear-gradient(90deg, #2563eb 0%, #22c55e 35%, #facc15 68%, #ef4444 100%)';
    ticksEl.innerHTML = '<span>22°C 涼爽</span><span>26°C 適溫</span><span>32°C 偏熱</span><span>37°C+ 高溫</span>';
  } else if (state.metricMode === 'ec') {
    titleEl.textContent = '土壤電導率 EC 分佈（ms/cm）';
    gradEl.style.background = 'linear-gradient(90deg, #94a3b8 0%, #facc15 45%, #10b981 100%)';
    ticksEl.innerHTML = '<span>0.00 低EC</span><span>0.08 一般</span><span>0.18 良好</span><span>0.25+ 高EC</span>';
  } else {
    const modeName = state.metricMode === 'minMoisture' ? '最乾點優先' : '雙點平均';
    titleEl.textContent = `土壤含水率補水熱區（${modeName} ｜ IDW 空間插值）`;
    gradEl.style.background = 'linear-gradient(90deg, #b91c1c 0%, #ef4444 28%, #f59e0b 52%, #22c55e 76%, #06b6d4 100%)';
    ticksEl.innerHTML = `<span>0% 嚴重乾旱</span><span>${state.criticalThreshold}% 急需補水</span><span>${state.warningThreshold}% 建議補水</span><span>${state.warningThreshold + 8}% 適中</span><span>35%+ 充沛</span>`;
  }
}

// ============================================================
// 9. 相機飛躍動畫與互動綁定
// ============================================================
function flyCameraTo(pos, target) {
  cameraAnim = {
    startPos: camera.position.clone(),
    startTarget: controls.target.clone(),
    endPos: pos.clone(),
    endTarget: target.clone(),
    t: 0
  };
}

function selectStation(stationId, shouldFly = false, sensorIdx = null) {
  state.selectedEnvId = null;
  state.selectedPyranometer = false;
  state.selectedTrackerKey = null;
  state.selectedStationId = stationId;
  renderStationList();
  renderDetailPanel();
  applyTrackersTo3D();

  if (shouldFly) {
    const station = state.stations.find(s => s.id === stationId);
    if (station) {
      const defaultFrontIdx = station.id === 'B2' ? 0 : 1;
      const targetIdx = (sensorIdx !== null && sensorIdx !== undefined) ? sensorIdx : defaultFrontIdx;
      const p = getSensorWorldPos(station, targetIdx);
      flyCameraTo(new THREE.Vector3(p.x + 12, 26, p.z + 26), new THREE.Vector3(p.x, 1.5, p.z));
    }
  }
}

function selectEnvStation(envId, shouldFly = false) {
  const envSt = state.environmentStations.find(e => e.id === envId);
  if (!envSt) return;
  state.selectedEnvId = envId;
  state.selectedPyranometer = false;
  state.selectedStationId = null;
  state.selectedTrackerKey = null;
  renderStationList();
  applyTrackersTo3D();

  setDetailPanelCollapsed(false);
  document.getElementById('detail-title').textContent = `🌤 ${envSt.zoneLabel}`;

  const avgTemp = (envSt.sensors.reduce((a, s) => a + s.temp, 0) / envSt.sensors.length).toFixed(1);
  const avgHum = (envSt.sensors.reduce((a, s) => a + s.humidity, 0) / envSt.sensors.length).toFixed(1);
  const avgLux = Math.round(envSt.sensors.reduce((a, s) => a + s.lux, 0) / envSt.sensors.length);

  const sensorsHtml = envSt.sensors.map(s => `
    <div class="sensor-subcard">
      <div class="sensor-subhead">
        <strong>${s.name}</strong>
        <span class="ssid-tag">${s.status || '線上'} · ${s.deviceId || s.ssid}</span>
      </div>
      <div class="sensor-time">最後更新：${s.updatedAt}</div>
      <div class="sensor-grid">
        <div class="metric-box">
          <span>氣溫</span>
          <strong style="color:#d97706">${s.temp.toFixed(1)}°C</strong>
        </div>
        <div class="metric-box">
          <span>相對濕度</span>
          <strong style="color:#0284c7">${s.humidity.toFixed(1)}%</strong>
        </div>
        <div class="metric-box">
          <span>光照度</span>
          <strong style="color:#b45309">${Math.round(s.lux).toLocaleString()}</strong>
        </div>
      </div>
    </div>
  `).join('');

  const linkBtn = envSt.dashboardUrl
    ? `<a class="btn btn-water" style="display:block;text-align:center;text-decoration:none;" href="${envSt.dashboardUrl}" target="_blank" rel="noopener noreferrer">🔗 開啟樂農小主機 Pro 即時儀表板</a>`
    : '';

  const stationTitle = envSt.id === 'B1_ENV' ? 'B1 氣象站總覽' : '對照組光度站總覽';
  document.getElementById('detail-content').innerHTML = `
    <div class="advice-box healthy">
      🌤 <b>${stationTitle}（${envSt.sensors.length} / ${envSt.sensors.length} 線上）</b><br/>
      平均氣溫 <b>${avgTemp}°C</b> ｜ 平均濕度 <b>${avgHum}%</b> ｜ 平均光照 <b>${avgLux.toLocaleString()} Lux</b>
    </div>
    <div style="font-size:11.5px;color:#475569;margin-bottom:8px;">
      來源主機：<b>儀表板-${envSt.hostId || 'tb2951'}</b> ｜ LoRa 閘道：<b>${envSt.gatewaySsid || 'tb3220'}</b>（每 ${envSt.reportIntervalSec || 300} 秒回報）
    </div>
    ${sensorsHtml}
    ${linkBtn}
  `;

  if (shouldFly) {
    const p = getStationWorldPos(envSt);
    flyCameraTo(new THREE.Vector3(p.x + 12, 24, p.z + 24), new THREE.Vector3(p.x, 2, p.z));
  }
}

function selectPyranometer() {
  state.selectedPyranometer = true;
  state.selectedEnvId = null;
  state.selectedStationId = null;
  state.selectedTrackerKey = null;
  renderStationList();
  applyTrackersTo3D();

  setDetailPanelCollapsed(false);
  const pyra = state.pyranometer;
  const hid = pyra?.hid || '289';
  document.getElementById('detail-title').textContent = `🔆 SEPV 日照計 (hid=${hid})`;

  const hasVal = pyra && pyra.irradianceWm2 !== null && pyra.irradianceWm2 !== undefined && Number.isFinite(Number(pyra.irradianceWm2));
  const irrNum = hasVal ? Number(pyra.irradianceWm2) : null;
  const level = formatIrradianceLevel(irrNum);
  const simPrText = (pyra?.simPr !== null && pyra?.simPr !== undefined && Number.isFinite(Number(pyra.simPr)))
    ? `${(Number(pyra.simPr) * 100).toFixed(1)}%`
    : 'N/A';
  const etodayText = (pyra?.etoday !== null && pyra?.etoday !== undefined && Number.isFinite(Number(pyra.etoday)))
    ? `${Number(pyra.etoday).toFixed(3)}`
    : 'N/A';

  const b1 = state.environmentStations.find(e => e.id === 'B1_ENV');
  const ctrl = state.environmentStations.find(e => e.id === 'CTRL_ENV');
  const b1Lux = b1 && b1.sensors.length
    ? `${Math.round(b1.sensors.reduce((a, s) => a + s.lux, 0) / b1.sensors.length).toLocaleString()} Lux`
    : '--';
  const ctrlLux = ctrl && ctrl.sensors.length
    ? `${Math.round(ctrl.sensors.reduce((a, s) => a + s.lux, 0) / ctrl.sensors.length).toLocaleString()} Lux`
    : '--';

  const sourceUrl = pyra?.source || `https://pm.sepv.com.tw/solarv8/engineer?hid=${hid}`;

  document.getElementById('detail-content').innerHTML = `
    <div class="advice-box ${level.cls}">
      🔆 <b>${pyra?.description || '日照計'}（${pyra?.status || (hasVal ? '線上' : '離線')}）</b><br/>
      即時日射量 <b style="font-size:16px;color:#b45309;">${hasVal ? `${Math.round(irrNum).toLocaleString()} W/m²` : '-- W/m²'}</b><br/>
      日照評估：<b>${level.label}</b>
    </div>
    <div style="font-size:11.5px;color:#475569;margin-bottom:8px;">
      案場：<b>${pyra?.siteName || '薯光能源．大林．糖廠薯光計劃農電共生試驗案'}</b><br/>
      來源：<b>SunEdge PV 工程模式 (hid=${hid})</b>
    </div>
    <div class="sensor-subcard">
      <div class="sensor-subhead">
        <strong>${pyra?.description || '日照計'}</strong>
        <span class="ssid-tag">${pyra?.status || '線上'} · Meter ${pyra?.meterId || '01'}</span>
      </div>
      <div class="sensor-time">最後更新：${pyra?.updatedAt || '--'}</div>
      <div class="sensor-grid">
        <div class="metric-box">
          <span>日射量</span>
          <strong style="color:#b45309">${hasVal ? `${Math.round(irrNum).toLocaleString()} W/m²` : '--'}</strong>
        </div>
        <div class="metric-box">
          <span>模擬 PR</span>
          <strong style="color:#0284c7">${simPrText}</strong>
        </div>
        <div class="metric-box">
          <span>今日累積</span>
          <strong style="color:#15803d">${etodayText}</strong>
        </div>
      </div>
    </div>
    <div class="sensor-subcard">
      <div class="sensor-subhead">
        <strong>案場照度對照（Lux vs W/m²）</strong>
        <span class="ssid-tag">跨系統參照</span>
      </div>
      <div class="sensor-grid" style="grid-template-columns:repeat(2,1fr);">
        <div class="metric-box">
          <span>B1 氣象平均</span>
          <strong style="color:#0369a1">${b1Lux}</strong>
        </div>
        <div class="metric-box">
          <span>對照組無遮蔭</span>
          <strong style="color:#9333ea">${ctrlLux}</strong>
        </div>
      </div>
    </div>
    <a class="btn btn-water" style="display:block;text-align:center;text-decoration:none;" href="${sourceUrl}" target="_blank" rel="noopener noreferrer">🔗 開啟 SunEdge PV 工程模式 (hid=${hid})</a>
  `;
}

function setCameraPreset(preset) {
  if (preset === 'overview') {
    flyCameraTo(new THREE.Vector3(2, 92, 122), new THREE.Vector3(-1, 0, -2));
  } else if (preset === 'top') {
    flyCameraTo(new THREE.Vector3(-1, 158, 3.5), new THREE.Vector3(-1, 0, 2));
  } else if (preset === 'aerial') {
    // 對應使用者上傳空拍圖的斜角方向
    flyCameraTo(new THREE.Vector3(-82, 66, 82), new THREE.Vector3(0, 0, 0));
  } else if (preset === 'dry') {
    // 自動找最乾站點飛過去
    const driest = [...state.stations]
      .filter(s => s.isCoreFive)
      .sort((a, b) => getStationMetrics(a).minMoisture - getStationMetrics(b).minMoisture)[0];
    if (driest) selectStation(driest.id, true);
  }
}

let toastTimer = null;
function showToast(message, isError = false) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.toggle('error', isError);
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 4200);
}

// 若部署於 GitHub Pages，直接從 raw.githubusercontent.com 讀取 main 最新 JSON，
// 避免 GitHub Actions 用 GITHUB_TOKEN 推送時未觸發 Pages 重編譯而讀到舊快取
function getRemoteDataUrl(filename) {
  const host = window.location.hostname || '';
  if (host.endsWith('.github.io')) {
    const owner = host.replace(/\.github\.io$/, '');
    const repo = (window.location.pathname || '').split('/').filter(Boolean)[0];
    if (owner && repo) {
      return `https://raw.githubusercontent.com/${owner}/${repo}/main/data/${filename}?t=${Date.now()}`;
    }
  }
  return `./data/${filename}?t=${Date.now()}`;
}

async function fetchLatestStaticJson(filename) {
  const primaryUrl = getRemoteDataUrl(filename);
  try {
    const r = await fetch(primaryUrl, { cache: 'no-store' });
    if (r.ok) return await r.json();
  } catch {}
  const fallback = await fetch(`./data/${filename}?t=${Date.now()}`, { cache: 'no-store' });
  if (!fallback.ok) throw new Error(`載入 ${filename} 失敗 (HTTP ${fallback.status})`);
  return await fallback.json();
}

async function fetchLatestStaticSensors() {
  return fetchLatestStaticJson('sensors.json');
}

async function fetchLatestStaticTrackers() {
  return fetchLatestStaticJson('trackers.json');
}

async function triggerSepvSyncOnly() {
  if (state.sepvLiveSyncAvailable) {
    const res = await fetch(`${state.liveSyncApiBase}/api/sync-trackers`, { method: 'POST' });
    const payload = await res.json();
    if (!res.ok || !payload.ok || !payload.data) {
      throw new Error(payload.error || `HTTP ${res.status}`);
    }
    rawTrackerSnapshot = payload.data;
  } else {
    rawTrackerSnapshot = await fetchLatestStaticTrackers();
  }
  state.trackerSourceMode = 'sepv';
  state.trackerPreset = 'live';
  loadTrackersFromSnapshot(rawTrackerSnapshot);
  syncTrackerModeButtons();
  applyTrackersTo3D();
  if (state.selectedTrackerKey) renderTrackerDetailPanel(state.selectedTrackerKey);
  return rawTrackerSnapshot;
}

async function applyLiveSyncPayload(payload, { silent = false } = {}) {
  if (!payload || !payload.ok) return false;
  let changed = false;
  if (payload.data) {
    rawSnapshot = payload.data;
    state.stations = structuredClone(rawSnapshot.stations);
    state.environmentStations = structuredClone(rawSnapshot.environmentStations);
    if (rawSnapshot.pyranometer) {
      state.pyranometer = structuredClone(rawSnapshot.pyranometer);
    }
    changed = true;
  }
  if (payload.pyranometer) {
    state.pyranometer = structuredClone(payload.pyranometer);
    if (rawSnapshot) rawSnapshot.pyranometer = structuredClone(payload.pyranometer);
    changed = true;
  }
  if (payload.trackers) {
    rawTrackerSnapshot = payload.trackers;
    if (!silent || state.trackerPreset === 'live') {
      state.trackerPreset = 'live';
      loadTrackersFromSnapshot(rawTrackerSnapshot);
      syncTrackerModeButtons();
    }
    changed = true;
  }
  if (changed) updateAllVisuals();
  return changed;
}

async function fetchLiveSyncSilent() {
  if (!state.liveSyncAvailable) return false;
  try {
    const res = await fetch(`${state.liveSyncApiBase}/api/sync`, { method: 'POST' });
    if (!res.ok) return false;
    const payload = await res.json();
    return await applyLiveSyncPayload(payload, { silent: true });
  } catch {
    return false;
  }
}

async function triggerLiveSync() {
  const btn = document.getElementById('btn-sync-live');
  if (!btn || btn.disabled) return;
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ 即時抓取中...';

  try {
    let freshSnapshot = null;
    let freshTrackers = null;
    let modeLabel = '';

    if (state.liveSyncAvailable) {
      // 本機 server.js 或 Cloudflare Workers 雲端代理：3 秒內即時登入 3 套樂農 + SEPV 追日監控
      const res = await fetch(`${state.liveSyncApiBase}/api/sync`, { method: 'POST' });
      const payload = await res.json();
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error || `HTTP ${res.status}`);
      }
      if (payload.data) freshSnapshot = payload.data;
      if (payload.trackers) freshTrackers = payload.trackers;
      const r = payload.report || {};
      const okCount = [r.agrikit?.ok, r.b1Pro?.ok, r.ctrlPro?.ok].filter(Boolean).length;
      const sepvTxt = r.sepv?.ok ? `｜SEPV 追日 ${r.sepv.count} 座 (${r.sepv.capturedAt})` : '';
      const pyraVal = r.pyranometer?.irradianceWm2 ?? payload.pyranometer?.irradianceWm2 ?? payload.data?.pyranometer?.irradianceWm2;
      const pyraTxt = r.pyranometer?.ok && pyraVal !== null && pyraVal !== undefined ? `｜日照計 ${pyraVal} W/m²` : '';
      const srcTag = state.liveSyncApiBase ? '雲端即時' : '本機即時';
      modeLabel = `${srcTag}同步 ${okCount}/3 樂農系統${sepvTxt}${pyraTxt}`;
      if (payload.pyranometer) {
        if (freshSnapshot) {
          freshSnapshot.pyranometer = payload.pyranometer;
        } else {
          state.pyranometer = structuredClone(payload.pyranometer);
        }
      }
    } else {
      // 備援模式：直接讀取 main 分支最新的 sensors.json 與 trackers.json
      const [sRes, tRes] = await Promise.allSettled([
        fetchLatestStaticSensors(),
        fetchLatestStaticTrackers()
      ]);
      if (sRes.status === 'fulfilled') freshSnapshot = sRes.value;
      if (tRes.status === 'fulfilled') freshTrackers = tRes.value;
      if (!freshSnapshot && !freshTrackers) throw new Error('無法載入雲端數據');
      modeLabel = `已重新載入雲端數據（土濕：${freshSnapshot?.capturedAt || '--'} ｜ 追日：${freshTrackers?.capturedAt || '--'}）`;
    }

    if (freshSnapshot) {
      rawSnapshot = freshSnapshot;
      state.stations = structuredClone(rawSnapshot.stations);
      state.environmentStations = structuredClone(rawSnapshot.environmentStations);
      if (rawSnapshot.pyranometer) {
        state.pyranometer = structuredClone(rawSnapshot.pyranometer);
      }
    }
    if (freshTrackers) {
      rawTrackerSnapshot = freshTrackers;
      state.trackerPreset = 'live';
      loadTrackersFromSnapshot(rawTrackerSnapshot);
      syncTrackerModeButtons();
    }
    updateAllVisuals();
    showToast(`✅ ${modeLabel}`);
  } catch (err) {
    showToast(`❌ 同步失敗：${err.message}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = origText;
  }
}

function resetToSnapshot() {
  state.stations = structuredClone(rawSnapshot.stations);
  state.environmentStations = structuredClone(rawSnapshot.environmentStations);
  state.pyranometer = rawSnapshot.pyranometer ? structuredClone(rawSnapshot.pyranometer) : null;
  updateAllVisuals();
}

function bindUI() {
  // 模式切換
  document.querySelectorAll('#metric-mode .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#metric-mode .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.metricMode = btn.dataset.mode;
      updateAllVisuals();
    });
  });

  // 滑桿事件
  const sliderCrit = document.getElementById('slider-critical');
  const sliderWarn = document.getElementById('slider-warning');
  sliderCrit.addEventListener('input', (e) => {
    state.criticalThreshold = Number(e.target.value);
    if (state.warningThreshold <= state.criticalThreshold + 1) {
      state.warningThreshold = state.criticalThreshold + 2;
      sliderWarn.value = state.warningThreshold;
      document.getElementById('val-warning').textContent = `${state.warningThreshold}%`;
    }
    document.getElementById('val-critical').textContent = `${state.criticalThreshold}%`;
    updateAllVisuals();
  });

  sliderWarn.addEventListener('input', (e) => {
    state.warningThreshold = Math.max(state.criticalThreshold + 2, Number(e.target.value));
    sliderWarn.value = state.warningThreshold;
    document.getElementById('val-warning').textContent = `${state.warningThreshold}%`;
    updateAllVisuals();
  });

  document.getElementById('slider-heat-opacity').addEventListener('input', (e) => {
    state.heatOpacity = Number(e.target.value) / 100;
    document.getElementById('val-heat-opacity').textContent = `${e.target.value}%`;
    if (heatmapMesh) heatmapMesh.material.opacity = state.heatOpacity;
  });

  document.getElementById('input-solar-date').addEventListener('change', (e) => {
    if (e.target.value) {
      state.solarDate = e.target.value;
      rebuildSolarArc();
      updateSunAndTrackers();
    }
  });

  document.getElementById('toggle-backtracking').addEventListener('change', (e) => {
    state.backtracking = e.target.checked;
    updateSunAndTrackers();
  });

  document.getElementById('slider-sun-hour').addEventListener('input', (e) => {
    state.sunHour = Number(e.target.value);
    updateSunAndTrackers();
  });

  document.getElementById('slider-panel-opacity').addEventListener('input', (e) => {
    state.panelOpacity = Number(e.target.value) / 100;
    document.getElementById('val-panel-opacity').textContent = `${e.target.value}%`;
    if (panelMaterial) {
      panelMaterial.opacity = state.panelOpacity;
      panelMaterial.visible = state.panelOpacity > 0.01;
    }
    trackerRegistry.forEach((entry) => {
      entry.panelMat.opacity = state.panelOpacity;
      entry.panelMat.visible = state.panelOpacity > 0.01;
    });
  });

  // SEPV 追日來源模式切換（現場實測 vs 天文模擬）
  document.querySelectorAll('#tracker-source-mode .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.trackerSourceMode = btn.dataset.source;
      if (state.trackerSourceMode === 'sepv') {
        state.autoSun = false;
        const autoEl = document.getElementById('toggle-auto-sun');
        if (autoEl) autoEl.checked = false;
      }
      syncTrackerModeButtons();
      updateSunAndTrackers();
    });
  });

  // 角度顯示格式切換（÷100 絕對角 vs 相對傾角）
  document.querySelectorAll('#angle-scale-mode .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setAngleScaleMode(btn.dataset.scale, true);
    });
  });

  // 工程姿態快選（現場實測 / VEH-A / VEH-B / CLEAN / 水平 0°）
  document.querySelectorAll('.preset-grid .btn-chip[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      applyTrackerPreset(btn.dataset.preset);
      const labels = {
        live: '已還原 SEPV 現場實測 154 座角度',
        vehA: '已套用附件 VEH-A 交錯開道姿態（135° / 225°）',
        vehB: '已套用附件 VEH-B 交錯開道姿態（225° / 135°）',
        clean: '已套用附件 CLEAN 清洗姿態（190° / 170°）',
        flat: '已套用全場水平停放（0°）'
      };
      showToast(`☀️ ${labels[btn.dataset.preset] || '已切換追日姿態'}`);
    });
  });

  document.getElementById('slider-anomaly-threshold')?.addEventListener('input', (e) => {
    state.anomalyThresholdPct = Number(e.target.value);
    state.anomalyThresholdDeg = Number(((state.anomalyThresholdPct / 100) * 90).toFixed(2));
    const valEl = document.getElementById('val-anomaly-threshold');
    if (valEl) valEl.textContent = `${state.anomalyThresholdPct.toFixed(1)}%（±${state.anomalyThresholdDeg.toFixed(1)}°）`;
    applyTrackersTo3D();
    if (state.selectedTrackerKey) renderTrackerDetailPanel(state.selectedTrackerKey);
  });

  document.getElementById('toggle-tracker-anomaly-labels')?.addEventListener('change', (e) => {
    state.showTrackerAnomalyLabels = e.target.checked;
    applyTrackersTo3D();
  });

  // 追日角度數值套用彈窗
  const trkModal = document.getElementById('tracker-modal');
  const trkText = document.getElementById('tracker-import-textarea');
  const trkMsg = document.getElementById('tracker-import-msg');
  const qaScope = document.getElementById('qa-scope');
  const qaValue = document.getElementById('qa-value');

  // 補齊 20 排至快速範圍下拉選單
  if (qaScope && qaScope.options.length <= 7) {
    for (let col = 1; col <= 20; col++) {
      const opt = document.createElement('option');
      opt.value = `COL${col}`;
      opt.textContent = `第 ${col} 排`;
      qaScope.appendChild(opt);
    }
  }

  const openTrackerModal = () => {
    if (trkMsg) trkMsg.textContent = '';
    updateQuickApplyPreview();
    trkModal?.classList.remove('hidden');
  };

  document.getElementById('btn-open-tracker-apply')?.addEventListener('click', openTrackerModal);
  document.getElementById('btn-open-tracker-apply-side')?.addEventListener('click', openTrackerModal);
  document.getElementById('btn-close-tracker-modal')?.addEventListener('click', () => trkModal?.classList.add('hidden'));
  trkModal?.addEventListener('click', (e) => { if (e.target === trkModal) trkModal.classList.add('hidden'); });

  qaValue?.addEventListener('input', updateQuickApplyPreview);
  document.getElementById('btn-qa-apply')?.addEventListener('click', () => {
    try {
      const scope = qaScope.value;
      const val = qaValue.value.trim();
      const count = parseAndApplyTrackerText(`${scope}=${val}`);
      const norm = normalizeInputToRaw(val);
      const tilt = computeTrackerTilt(norm);
      if (trkMsg) {
        trkMsg.style.color = '#15803d';
        trkMsg.textContent = `✅ 已套用 ${count} 座追日器 → 原始值 ${norm}（${tilt.detailLabel}）`;
      }
      showToast(`✅ 已套用 ${count} 座太陽能板為 ${tilt.detailLabel}`);
    } catch (err) {
      if (trkMsg) {
        trkMsg.style.color = '#dc2626';
        trkMsg.textContent = `❌ 套用失敗：${err.message}`;
      }
    }
  });

  document.getElementById('btn-tracker-load-current')?.addEventListener('click', () => {
    const lines = [];
    trackerRegistry.forEach((en, key) => {
      const v = trackerValues.get(key);
      lines.push(`${key}=${v ? v.raw : 0}`);
    });
    if (trkText) trkText.value = lines.join('\n');
    if (trkMsg) {
      trkMsg.style.color = '#0284c7';
      trkMsg.textContent = `📄 已載入目前 ${lines.length} 座追日器數值，可直接修改後按「立即套用到 3D 案場」。`;
    }
  });

  document.getElementById('btn-tracker-reset-live')?.addEventListener('click', () => {
    applyTrackerPreset('live');
    if (trkMsg) {
      trkMsg.style.color = '#15803d';
      trkMsg.textContent = `✅ 已還原 SEPV 現場實測快照（${rawTrackerSnapshot?.capturedAt || '--'}）。`;
    }
    showToast('✅ 已還原 SEPV 現場實測角度');
  });

  document.getElementById('btn-tracker-sync-now')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    const orig = b.textContent;
    b.disabled = true;
    b.textContent = '⏳ 連線 SEPV 中...';
    try {
      const fresh = await triggerSepvSyncOnly();
      if (trkMsg) {
        trkMsg.style.color = '#15803d';
        trkMsg.textContent = `✅ 已取得 SEPV 大林最新資料（${fresh.activeTrackerCount} 座，擷取時間 ${fresh.capturedAt}）！`;
      }
      showToast(`✅ SEPV 追日已同步：${fresh.activeTrackerCount} 座 (${fresh.capturedAt})`);
    } catch (err) {
      if (trkMsg) {
        trkMsg.style.color = '#dc2626';
        trkMsg.textContent = `❌ SEPV 同步失敗：${err.message}`;
      }
    } finally {
      b.disabled = false;
      b.textContent = orig;
    }
  });

  document.getElementById('btn-tracker-apply-batch')?.addEventListener('click', () => {
    try {
      const count = parseAndApplyTrackerText(trkText?.value || '');
      if (trkMsg) {
        trkMsg.style.color = '#15803d';
        trkMsg.textContent = `✅ 成功解析並套用 ${count} 座太陽能板至 3D 案場！`;
      }
      showToast(`✅ 已更新 ${count} 座太陽能板角度`);
    } catch (err) {
      if (trkMsg) {
        trkMsg.style.color = '#dc2626';
        trkMsg.textContent = `❌ ${err.message}`;
      }
    }
  });

  const syncSensorsVisibilityUI = () => {
    const chk = document.getElementById('toggle-show-sensors');
    const btn = document.getElementById('btn-toggle-sensors');
    if (chk) chk.checked = state.showSoilSensors;
    if (btn) {
      btn.textContent = state.showSoilSensors ? '☀️ 隱藏土濕（純看模組）' : '👁 顯示土濕與偵測器';
      btn.classList.toggle('is-hidden-mode', !state.showSoilSensors);
    }
    // 切換為純看模組時，若右側正開著土壤站點卡片就自動收合，避免佔用視角
    if (!state.showSoilSensors && !state.selectedTrackerKey) {
      setDetailPanelCollapsed(true);
    }
  };

  document.getElementById('toggle-show-sensors')?.addEventListener('change', (e) => {
    state.showSoilSensors = e.target.checked;
    syncSensorsVisibilityUI();
    updateAllVisuals();
  });

  document.getElementById('btn-toggle-sensors')?.addEventListener('click', () => {
    state.showSoilSensors = !state.showSoilSensors;
    syncSensorsVisibilityUI();
    updateAllVisuals();
    showToast(state.showSoilSensors ? '👁 已顯示 3D 土濕熱區與偵測器' : '☀️ 已隱藏土濕標籤與熱區（純檢視太陽能模組）');
  });

  document.getElementById('toggle-control-group').addEventListener('change', (e) => {
    state.showControlGroup = e.target.checked;
    updateAllVisuals();
  });

  document.getElementById('toggle-labels').addEventListener('change', (e) => {
    state.showLabels = e.target.checked;
    updateAllVisuals();
  });

  document.getElementById('toggle-auto-sun').addEventListener('change', (e) => {
    state.autoSun = e.target.checked;
  });

  document.querySelectorAll('.camera-grid .btn-chip').forEach(btn => {
    btn.addEventListener('click', () => setCameraPreset(btn.dataset.cam));
  });

  document.getElementById('btn-top-view').addEventListener('click', () => setCameraPreset('top'));
  document.getElementById('btn-sync-live').addEventListener('click', triggerLiveSync);

  function openEnvShortcut(envId) {
    if (!state.showControlGroup) {
      state.showControlGroup = true;
      document.getElementById('toggle-control-group').checked = true;
      updateAllVisuals();
    }
    selectEnvStation(envId, true);
  }

  document.getElementById('kpi-env').addEventListener('click', () => openEnvShortcut('B1_ENV'));
  document.getElementById('kpi-pyranometer')?.addEventListener('click', () => selectPyranometer());
  document.getElementById('btn-jump-b1').addEventListener('click', () => openEnvShortcut('B1_ENV'));
  document.getElementById('btn-jump-ctrl-lux').addEventListener('click', () => openEnvShortcut('CTRL_ENV'));
  document.getElementById('btn-jump-pyranometer')?.addEventListener('click', () => selectPyranometer());

  document.getElementById('btn-close-detail').addEventListener('click', () => {
    setDetailPanelCollapsed(true);
  });

  // 控制資訊欄：隱藏／展開 與 底部橫排／左側直排 切換
  const syncControlPanelUI = () => {
    const panel = document.getElementById('control-panel');
    const reopenBtn = document.getElementById('btn-reopen-control');
    const dockBtn = document.getElementById('btn-toggle-control-dock');
    if (!panel) return;
    const isBottom = state.controlPanelDock === 'bottom';
    const isHidden = state.controlPanelHidden;

    panel.classList.toggle('dock-bottom', isBottom);
    panel.classList.toggle('collapsed', isHidden);
    document.body.classList.toggle('has-bottom-dock', isBottom && !isHidden);

    if (dockBtn) {
      dockBtn.textContent = isBottom ? '⬅️ 移到左側' : '⬇️ 移到底部';
    }
    if (reopenBtn) {
      reopenBtn.classList.toggle('hidden', !isHidden);
      reopenBtn.classList.toggle('dock-left-pos', !isBottom);
    }
    syncDynamicLayoutOffsets();
  };

  document.getElementById('btn-hide-control')?.addEventListener('click', () => {
    state.controlPanelHidden = true;
    syncControlPanelUI();
  });

  document.getElementById('btn-reopen-control')?.addEventListener('click', () => {
    state.controlPanelHidden = false;
    syncControlPanelUI();
  });

  document.getElementById('btn-toggle-control-dock')?.addEventListener('click', () => {
    state.controlPanelDock = state.controlPanelDock === 'bottom' ? 'left' : 'bottom';
    state.controlPanelHidden = false;
    syncControlPanelUI();
  });

  syncControlPanelUI();

  document.getElementById('btn-reopen-detail')?.addEventListener('click', () => {
    if (state.selectedTrackerKey) {
      renderTrackerDetailPanel(state.selectedTrackerKey);
    } else if (state.selectedEnvId) {
      selectEnvStation(state.selectedEnvId, false);
    } else {
      if (!state.selectedStationId && state.stations.length) {
        state.selectedStationId = state.stations[0].id;
      }
      renderDetailPanel();
    }
    setDetailPanelCollapsed(false);
  });

  // 參考圖彈窗
  const imgModal = document.getElementById('image-modal');
  document.getElementById('btn-ref-blueprint').addEventListener('click', () => {
    document.getElementById('image-modal-title').textContent = '🗺 大林薯光案場 — 工程配置圖（20 排與五大感測位置）';
    document.getElementById('image-modal-img').src = './assets/blueprint.jpg';
    imgModal.classList.remove('hidden');
  });
  document.getElementById('btn-ref-aerial').addEventListener('click', () => {
    document.getElementById('image-modal-title').textContent = '🛰 大林薯光案場 — 現場空拍圖';
    document.getElementById('image-modal-img').src = './assets/aerial.jpg';
    imgModal.classList.remove('hidden');
  });
  document.getElementById('btn-close-image-modal').addEventListener('click', () => imgModal.classList.add('hidden'));
  imgModal.addEventListener('click', (e) => { if (e.target === imgModal) imgModal.classList.add('hidden'); });

  // 數據匯入彈窗
  const impModal = document.getElementById('import-modal');
  const impText = document.getElementById('import-textarea');
  const impMsg = document.getElementById('import-msg');
  document.getElementById('btn-import').addEventListener('click', () => {
    impText.value = JSON.stringify(state.stations, null, 2);
    impMsg.textContent = '';
    impModal.classList.remove('hidden');
  });
  document.getElementById('btn-close-import-modal').addEventListener('click', () => impModal.classList.add('hidden'));
  impModal.addEventListener('click', (e) => { if (e.target === impModal) impModal.classList.add('hidden'); });

  document.getElementById('btn-reset-snapshot').addEventListener('click', () => {
    resetToSnapshot();
    impText.value = JSON.stringify(state.stations, null, 2);
    impMsg.style.color = '#15803d';
    impMsg.textContent = '✅ 已還原為最新實測數據。';
  });

  document.getElementById('btn-apply-import').addEventListener('click', () => {
    try {
      const parsed = JSON.parse(impText.value);
      if (!Array.isArray(parsed) || !parsed[0]?.sensors) {
        throw new Error('格式不符，請維持 stations 陣列結構。');
      }
      state.stations = parsed;
      updateAllVisuals();
      impMsg.style.color = '#15803d';
      impMsg.textContent = '✅ 已套用最新感測數據並重繪 3D 補水熱區！';
    } catch (err) {
      impMsg.style.color = '#dc2626';
      impMsg.textContent = `❌ JSON 解析失敗：${err.message}`;
    }
  });
}

// ============================================================
// 10. 主迴圈與啟動
// ============================================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();
  const elapsed = clock.getElapsedTime();

  // 自動追日演示（從當日日出前 15 分鐘播到日落後 15 分鐘，呈現完整逆追蹤→追日→逆追蹤→停放）
  if (state.autoSun) {
    const solRange = calcSolarPosition(state.solarDate, 12);
    const startH = Math.max(5, solRange.sunriseHour - 0.25);
    const endH = Math.min(19.5, solRange.sunsetHour + 0.25);
    state.sunHour += dt * 1.05;
    if (state.sunHour > endH || state.sunHour < startH) state.sunHour = startH;
    document.getElementById('slider-sun-hour').value = state.sunHour.toFixed(2);
    updateSunAndTrackers();
  }

  // 相機飛躍插值
  if (cameraAnim) {
    cameraAnim.t = Math.min(1, cameraAnim.t + dt * 1.7);
    const ease = 1 - Math.pow(1 - cameraAnim.t, 3);
    camera.position.lerpVectors(cameraAnim.startPos, cameraAnim.endPos, ease);
    controls.target.lerpVectors(cameraAnim.startTarget, cameraAnim.endTarget, ease);
    if (cameraAnim.t >= 1) cameraAnim = null;
  }

  // 缺水站點動態脈衝波紋與警示球呼吸燈
  stationVisuals.forEach((vis) => {
    if (vis.pulseRing.visible) {
      const phase = (elapsed * 0.9) % 1;
      const scale = 0.85 + phase * 1.85;
      vis.pulseRing.scale.set(scale, scale, 1);
      vis.pulseRing.material.opacity = (1 - phase) * 0.85;
    }
    if (vis.beam.visible) {
      vis.beamMat.opacity = 0.16 + Math.sin(elapsed * 4.5) * 0.1;
    }
  });

  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

function syncDynamicLayoutOffsets() {
  const topbar = document.querySelector('.topbar');
  if (topbar) {
    const rect = topbar.getBoundingClientRect();
    const offset = Math.max(66, Math.ceil(rect.bottom + 8));
    document.documentElement.style.setProperty('--topbar-offset', `${offset}px`);
  }
  const ctrl = document.getElementById('control-panel');
  const isBottomOpen = ctrl && ctrl.classList.contains('dock-bottom') && !ctrl.classList.contains('collapsed');
  if (isBottomOpen) {
    // 使用 offsetHeight（不受收合展開 transform 動畫位移影響），確保底部留白精準無重疊
    const dockHeight = ctrl.offsetHeight || 196;
    const dockSpace = Math.max(180, Math.ceil(dockHeight + 18));
    document.documentElement.style.setProperty('--bottom-panel-offset', `${dockSpace}px`);
    document.documentElement.style.setProperty('--legend-bottom', `${dockSpace}px`);
  } else {
    document.documentElement.style.setProperty('--bottom-panel-offset', '68px');
    document.documentElement.style.setProperty('--legend-bottom', '12px');
  }
}

function setupTopbarLayoutSync() {
  const topbar = document.querySelector('.topbar');
  const ctrl = document.getElementById('control-panel');
  syncDynamicLayoutOffsets();
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(syncDynamicLayoutOffsets);
    if (topbar) ro.observe(topbar);
    if (ctrl) ro.observe(ctrl);
  }
  window.addEventListener('resize', syncDynamicLayoutOffsets);
}

async function bootstrap() {
  setupTopbarLayoutSync();
  // 本機優先使用 server.js 即時 API；線上 GitHub Pages 自動改走 Cloudflare Workers 即時代理
  const isLocalHost = ['127.0.0.1', 'localhost'].includes(window.location.hostname);
  if (isLocalHost) {
    try {
      const capRes = await fetch('/api/capabilities', { cache: 'no-store' });
      if (capRes.ok) {
        const cap = await capRes.json();
        state.liveSyncAvailable = Boolean(cap.liveSync);
        state.sepvLiveSyncAvailable = Boolean(cap.sepvLiveSync);
        state.liveSyncApiBase = '';
      }
    } catch {}
  }
  if (!state.liveSyncAvailable && CLOUD_LIVE_API_BASE) {
    state.liveSyncAvailable = true;
    state.sepvLiveSyncAvailable = true;
    state.liveSyncApiBase = CLOUD_LIVE_API_BASE;
  }

  const [sensorData, mapRes, trackerRes] = await Promise.allSettled([
    fetchLatestStaticSensors(),
    fetch('./data/tracker_mapping.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null),
    fetchLatestStaticTrackers()
  ]);

  if (sensorData.status === 'fulfilled' && sensorData.value) {
    rawSnapshot = sensorData.value;
    state.stations = structuredClone(rawSnapshot.stations);
    state.environmentStations = structuredClone(rawSnapshot.environmentStations);
    state.pyranometer = rawSnapshot.pyranometer ? structuredClone(rawSnapshot.pyranometer) : null;
  }
  if (mapRes.status === 'fulfilled' && mapRes.value) {
    trackerMapping = mapRes.value;
  }
  if (trackerRes.status === 'fulfilled' && trackerRes.value) {
    rawTrackerSnapshot = trackerRes.value;
  }

  initScene();
  loadTrackersFromSnapshot(rawTrackerSnapshot);
  buildSensorObjects();
  bindUI();
  syncTrackerModeButtons();
  updateAllVisuals();
  animate();

  // 雲端開啟網頁後立刻於背景拉取一次 Cloudflare Workers 當下即時數據，並每 5 分鐘自動刷新
  if (state.liveSyncApiBase) {
    fetchLiveSyncSilent().then((updated) => {
      if (updated) {
        const pyraTxt = state.pyranometer?.irradianceWm2 !== null && state.pyranometer?.irradianceWm2 !== undefined
          ? ` ｜ 日射量 ${Math.round(Number(state.pyranometer.irradianceWm2))} W/m²`
          : '';
        showToast(`⚡ 已自動更新至即時數據（土濕 ${rawSnapshot?.capturedAt || '--'} ｜ 追日 ${rawTrackerSnapshot?.capturedAt || '--'}${pyraTxt}）`);
      }
    });
    setInterval(() => {
      fetchLiveSyncSilent();
    }, 5 * 60 * 1000);
  }
}

bootstrap();
