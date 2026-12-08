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
    const z = colDef.zStart + (colDef.zEnd - colDef.zStart) * station.rowFrac;
    return new THREE.Vector3(x, 0, z);
  }
  // 對照組位於左上角無遮蔭空地
  const z = -29 + station.rowFrac * 45;
  return new THREE.Vector3(x, 0, z);
}

// ============================================================
// 2. 全域狀態管理
// ============================================================
let rawSnapshot = null;
let state = {
  stations: [],
  environmentStations: [],
  selectedStationId: 'B2',
  selectedEnvId: null,
  liveSyncAvailable: false,
  metricMode: 'minMoisture', // minMoisture | avgMoisture | temp | ec
  criticalThreshold: 12,
  warningThreshold: 18,
  heatOpacity: 0.82,
  solarDate: '2026-12-07',
  sunHour: 9.75,
  backtracking: true,
  panelOpacity: 0.62,
  showControlGroup: false,
  showLabels: true,
  autoSun: false
};

// Three.js 物件參考
let scene, camera, renderer, labelRenderer, controls, sunLight, hemiLight, sunSphere, sunArcLine, sunRayLine;
let trackerPivots = [];
let panelMaterial = null;
let heatmapCanvas, heatmapCtx, heatmapTexture, heatmapMesh;
let stationVisuals = new Map();
let envVisuals = [];
let clickableMeshes = [];
let cameraAnim = null;

// ============================================================
// 3. 指標計算與顏色對應
// ============================================================
function getStationMetrics(station) {
  const moistures = station.sensors.map(s => Number(s.moisture));
  const temps = station.sensors.map(s => Number(s.temp));
  const ecs = station.sensors.map(s => Number(s.ec));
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

  return { minMoisture, avgMoisture, maxTemp, avgTemp, avgEc, status, statusLabel, displayValue, unit };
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
  scene.background = new THREE.Color(0x0c1628);
  scene.fog = new THREE.FogExp2(0x0c1628, 0.0032);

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

  // 光源
  hemiLight = new THREE.HemisphereLight(0xbfe3ff, 0x1e3a28, 0.9);
  scene.add(hemiLight);

  sunLight = new THREE.DirectionalLight(0xfff7e6, 2.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -75;
  sunLight.shadow.camera.right = 75;
  sunLight.shadow.camera.top = 60;
  sunLight.shadow.camera.bottom = -60;
  sunLight.shadow.camera.near = 5;
  sunLight.shadow.camera.far = 220;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  // 太陽視覺球 + 3D 太陽運行弧線 + 陽光指向線
  sunSphere = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  scene.add(sunSphere);

  sunArcLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.65 })
  );
  scene.add(sunArcLine);

  sunRayLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.32 })
  );
  scene.add(sunRayLine);

  buildEnvironmentGround();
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
    const hits = raycaster.intersectObjects(clickableMeshes, false);
    if (hits.length > 0 && hits[0].object.userData.stationId) {
      selectStation(hits[0].object.userData.stationId, true);
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function buildEnvironmentGround() {
  // 外圍農地底板
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(360, 280),
    new THREE.MeshStandardMaterial({ color: 0x16241c, roughness: 0.96 })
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

  // 案場內土壤與作物底面
  const fieldShape = new THREE.Shape();
  fieldShape.moveTo(boundaryPts[0].x, -boundaryPts[0].z);
  for (let i = 1; i < boundaryPts.length; i++) {
    fieldShape.lineTo(boundaryPts[i].x, -boundaryPts[i].z);
  }
  const fieldGeo = new THREE.ShapeGeometry(fieldShape);
  const fieldMesh = new THREE.Mesh(
    fieldGeo,
    new THREE.MeshStandardMaterial({ color: 0x263826, roughness: 0.95 })
  );
  fieldMesh.rotation.x = -Math.PI / 2;
  fieldMesh.position.y = -0.05;
  fieldMesh.receiveShadow = true;
  scene.add(fieldMesh);

  // 案場邊界線（淡灰白工程圍籬線）
  const lineGeo = new THREE.BufferGeometry().setFromPoints(boundaryPts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.7 });
  scene.add(new THREE.Line(lineGeo, lineMat));

  // 北側（上方）砂石農路（對應空拍圖左上側白色便道）
  const roadGeo = new THREE.PlaneGeometry(118, 5.2);
  const roadMesh = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({ color: 0x7c7463, roughness: 0.98 })
  );
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.rotation.z = -Math.atan2(15, 105);
  roadMesh.position.set(0, -0.03, -28.6);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // 東南角灌溉水渠（對應空拍圖右下水溝）
  const canal = new THREE.Mesh(
    new THREE.PlaneGeometry(46, 10),
    new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.25, metalness: 0.2 })
  );
  canal.rotation.x = -Math.PI / 2;
  canal.rotation.z = 0.62;
  canal.position.set(47, -0.1, 28);
  scene.add(canal);

  // 四邊方位地標（右＝東 E、左＝西 W、上＝北 N、下＝南 S）
  const compassItems = [
    { text: '東 E（日出）', x: 61, z: 3, color: '#fde047' },
    { text: '西 W（日落）', x: -61, z: 3, color: '#fb923c' },
    { text: '北 N', x: 0, z: -36, color: '#94a3b8' },
    { text: '南 S', x: 0, z: 43, color: '#94a3b8' }
  ];
  compassItems.forEach((item) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = item.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(4, 6, 248, 52, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = item.color;
    ctx.font = 'bold 26px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.text, 128, 33);

    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 2.9),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(item.x, 0.12, item.z);
    scene.add(mesh);
  });
}

function buildSolarTrackerArray() {
  const panelTex = createSolarPanelTexture();
  panelMaterial = new THREE.MeshStandardMaterial({
    map: panelTex,
    roughness: 0.28,
    metalness: 0.35,
    transparent: true,
    opacity: state.panelOpacity,
    side: THREE.DoubleSide
  });

  const postMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 });
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.75, roughness: 0.3 });
  const napierMat = new THREE.MeshStandardMaterial({ color: 0x1e5631, roughness: 0.92 });
  const cassavaMat = new THREE.MeshStandardMaterial({ color: 0x2d6a3e, roughness: 0.9 });

  const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.5, 6);
  const postMatrices = [];

  COLUMN_LAYOUT.forEach((colDef) => {
    const x = colToX(colDef.col);
    const length = colDef.zEnd - colDef.zStart;
    const centerZ = (colDef.zStart + colDef.zEnd) / 2;

    // 1. 下方作物綠帶（狼尾草 vs 樹薯）
    const cropStrip = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.55, length * 0.97),
      colDef.crop === 'napier' ? napierMat : cassavaMat
    );
    cropStrip.position.set(x, 0.26, centerZ);
    cropStrip.receiveShadow = true;
    scene.add(cropStrip);

    // 2. 立柱（每 9m 一根）
    const postCount = Math.max(2, Math.ceil(length / 9) + 1);
    for (let i = 0; i < postCount; i++) {
      const pz = colDef.zStart + (length * i) / (postCount - 1);
      const m = new THREE.Matrix4().makeTranslation(x, 1.25, pz);
      postMatrices.push(m);
    }

    // 3. 追日轉軸群組（Torque tube + 多段光電模組）
    const pivot = new THREE.Group();
    pivot.position.set(x, 2.55, centerZ);

    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, length, 6), tubeMat);
    tube.rotation.x = Math.PI / 2;
    pivot.add(tube);

    const segCount = colDef.strings.length;
    const segLen = (length - (segCount - 1) * 0.7) / segCount;
    for (let s = 0; s < segCount; s++) {
      const localZ = -length / 2 + segLen / 2 + s * (segLen + 0.7);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.07, segLen), panelMaterial);
      panel.position.set(0, 0.14, localZ);
      panel.castShadow = true;
      panel.receiveShadow = true;
      pivot.add(panel);
    }

    scene.add(pivot);
    trackerPivots.push(pivot);

    // 4. 排號地標（每排北側端點小牌）
    const numCanvas = document.createElement('canvas');
    numCanvas.width = 64;
    numCanvas.height = 64;
    const nctx = numCanvas.getContext('2d');
    nctx.fillStyle = 'rgba(15,23,42,0.85)';
    nctx.beginPath(); nctx.arc(32, 32, 26, 0, Math.PI * 2); nctx.fill();
    nctx.strokeStyle = '#64748b';
    nctx.lineWidth = 3;
    nctx.stroke();
    nctx.fillStyle = '#e2e8f0';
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
}

function buildLandmarks() {
  // 追日監控藍色機房（對應空拍圖藍色小屋＋工程圖右側追日監控區）
  const shedGroup = new THREE.Group();
  const shedBody = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 2.8, 6.2),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.2 })
  );
  shedBody.position.y = 1.4;
  shedBody.castShadow = true;
  shedGroup.add(shedBody);

  const shedRoof = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 0.25, 6.6),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.4 })
  );
  shedRoof.position.y = 2.9;
  shedGroup.add(shedRoof);

  shedGroup.position.set(50.5, 0, -10.5);
  scene.add(shedGroup);

  // 機房浮動標籤
  const shedDiv = document.createElement('div');
  shedDiv.className = 'label-3d env-label';
  shedDiv.style.pointerEvents = 'none';
  shedDiv.innerHTML = `<div class="l-title">🏠 追日監控機房</div><div class="l-sub">台電電桿 / 併網箱</div>`;
  const shedLabel = new CSS2DObject(shedDiv);
  shedLabel.position.set(50.5, 4.3, -10.5);
  scene.add(shedLabel);
  envVisuals.push({ group: shedGroup, label: shedLabel, alwaysVisible: true });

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

  // 核心 5 站進行 IDW 空間插值（若開啟對照組，對照組僅作為獨立小圓，不拉歪陣列內部熱區）
  const corePoints = state.stations
    .filter(st => st.isCoreFive)
    .map(st => {
      const pos = getStationWorldPos(st);
      const m = getStationMetrics(st);
      return { x: pos.x, z: pos.z, val: m.displayValue };
    });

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
// 6. 3D 土壤感測站與氣象站標記（含缺水脈衝波紋與浮動標籤）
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
    const pos = getStationWorldPos(station);
    const group = new THREE.Group();
    group.position.copy(pos);

    // 地面影響圈與脈衝警示環
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.7, 36),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.25;
    group.add(baseRing);

    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(2.8, 3.35, 36),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.24;
    group.add(pulseRing);

    // IoT 感測立桿 + 太陽能小主機箱
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 4.4, 10),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.3 })
    );
    pole.position.y = 2.2;
    pole.castShadow = true;
    group.add(pole);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.05, 0.65),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
    );
    box.position.y = 3.5;
    box.castShadow = true;
    group.add(box);

    // 頂端狀態光球 + 垂直光柱（穿透光電板也能一眼辨識）
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 0.85
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.68, 20, 20), beaconMat);
    beacon.position.y = 4.95;
    group.add(beacon);

    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 1.4, 9.5, 16, 1, true), beamMat);
    beam.position.y = 4.75;
    group.add(beam);

    // 透明加大點擊碰撞體
    const hitArea = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.6, 7.5, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitArea.position.y = 3.6;
    hitArea.userData.stationId = station.id;
    group.add(hitArea);
    clickableMeshes.push(hitArea);

    // 錯落設定各站標籤高度，確保 5 大核心點位在任何視角都不互相遮擋
    const labelHeights = { F2: 5.8, E12: 16.5, D7: 5.8, C12: 16.5, B2: 5.8, CTRL: 15.5 };
    const labelY = labelHeights[station.id] || 7.0;
    if (labelY > 7.5) {
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, labelY - 4.9, 6),
        new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55 })
      );
      stem.position.y = 4.9 + (labelY - 4.9) / 2;
      group.add(stem);
    }

    // 浮動 HTML 標籤
    const div = document.createElement('div');
    div.className = 'label-3d';
    div.addEventListener('click', (e) => {
      e.stopPropagation();
      selectStation(station.id, true);
    });
    const label = new CSS2DObject(div);
    label.position.set(0, labelY, 0);
    group.add(label);

    scene.add(group);
    stationVisuals.set(station.id, { group, baseRing, pulseRing, beacon, beaconMat, beam, beamMat, label, div, station });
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

function updateAllVisuals() {
  let cCrit = 0, cWarn = 0, cHealthy = 0;

  state.stations.forEach((station) => {
    const m = getStationMetrics(station);
    const vis = stationVisuals.get(station.id);
    if (!vis) return;

    const visible = station.isCoreFive || state.showControlGroup;
    vis.group.visible = visible;
    vis.label.visible = visible && state.showLabels;

    if (station.isCoreFive) {
      if (m.status === 'critical') cCrit++;
      else if (m.status === 'warning') cWarn++;
      else cHealthy++;
    }

    const hex = statusToHex(m.status);
    vis.baseRing.material.color.setHex(hex);
    vis.beaconMat.color.setHex(hex);
    vis.beaconMat.emissive.setHex(hex);
    vis.pulseRing.material.color.setHex(hex);
    vis.beamMat.color.setHex(hex);

    // 只有缺水或偏乾時顯示顯眼警示光柱與波紋
    vis.pulseRing.visible = m.status !== 'healthy';
    vis.beam.visible = m.status === 'critical';

    vis.div.className = `label-3d ${m.status}`;
    const icon = m.status === 'critical' ? '🚨' : (m.status === 'warning' ? '⚠️' : '✅');
    const valStr = state.metricMode === 'ec' ? m.displayValue.toFixed(2) : m.displayValue.toFixed(1);
    const subText = (state.metricMode === 'minMoisture' || state.metricMode === 'avgMoisture')
      ? m.statusLabel
      : `土濕 ${m.minMoisture.toFixed(1)}%`;

    vis.div.innerHTML = `
      <div class="l-title">${icon} ${station.id} ${station.crop}</div>
      <div class="l-val">${valStr} ${m.unit}</div>
      <div class="l-sub">${subText}</div>
    `;
  });

  // 切換對照組與 B1 氣象站可見性
  envVisuals.forEach(item => {
    if (item.isControlOnly) {
      item.group.visible = state.showControlGroup;
      if (item.label) item.label.visible = state.showControlGroup && state.showLabels;
    } else if (item.label) {
      item.label.visible = state.showLabels;
    }
  });

  // 更新頂部 KPI
  document.getElementById('count-critical').textContent = `${cCrit} 區`;
  document.getElementById('count-warning').textContent = `${cWarn} 區`;
  document.getElementById('count-healthy').textContent = `${cHealthy} 區`;

  updateEnvHeaderAndLabels();
  redrawHeatmap();
  renderStationList();
  if (state.selectedEnvId) {
    selectEnvStation(state.selectedEnvId, false);
  } else {
    renderDetailPanel();
  }
  updateLegendUI();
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
    sunLight.intensity = 2.35 * sunStrength;
    hemiLight.intensity = 0.55 + 0.45 * sunStrength;
    // 清晨／黃昏偏暖橘色、正午偏明亮日光白
    sunLight.color.setHSL(0.11, Math.max(0.08, 0.72 - sol.elevDeg / 55), 0.96);

    const orbPos = new THREE.Vector3(sol.sx * orbRadius, sol.sy * orbRadius, sol.sz * orbRadius);
    sunSphere.position.copy(orbPos);
    sunSphere.visible = true;

    sunRayLine.geometry.setFromPoints([orbPos, new THREE.Vector3(0, 2.5, 0)]);
    sunRayLine.visible = true;
    scene.background.setHex(0x0d182b);
  } else {
    // 夜間／日出前／日落後
    sunLight.position.set(0, 40, 20);
    sunLight.intensity = 0.22;
    hemiLight.intensity = 0.35;
    sunSphere.visible = false;
    sunRayLine.visible = false;
    scene.background.setHex(0x060b16);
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
  const tiltRad = THREE.MathUtils.degToRad(-trackerDeg);
  trackerPivots.forEach(p => { p.rotation.z = tiltRad; });

  // 更新左側天文與追日讀數
  const timeStr = formatHour(state.sunHour);
  let dirLabel = '水平 0°';
  if (Math.abs(trackerDeg) >= 0.5) {
    dirLabel = trackerDeg > 0
      ? `朝東 ${trackerDeg.toFixed(1)}°`
      : `朝西 ${Math.abs(trackerDeg).toFixed(1)}°`;
  }
  document.getElementById('val-sun-hour').textContent = `${timeStr}（${dirLabel}）`;
  document.getElementById('val-sun-times').textContent = `${formatHour(sol.sunriseHour)} ～ ${formatHour(sol.sunsetHour)}`;
  document.getElementById('val-sun-pos').textContent = isDay
    ? `仰角 ${sol.elevDeg.toFixed(1)}° ｜ 方位 ${sol.azimDeg.toFixed(0)}°（${azimuthToCompass(sol.azimDeg)}）`
    : `地平線下（${sol.elevDeg.toFixed(1)}°）`;
  document.getElementById('val-tracker-mode').textContent = modeText;
}

// ============================================================
// 8. 側邊欄與詳情面板渲染
// ============================================================
function renderStationList() {
  const listEl = document.getElementById('station-list');
  listEl.innerHTML = '';

  const visibleStations = state.stations.filter(s => s.isCoreFive || state.showControlGroup);
  // 依缺水緊急程度排序（最需要補水的排最前面）
  const sorted = [...visibleStations].sort((a, b) => getStationMetrics(a).minMoisture - getStationMetrics(b).minMoisture);

  sorted.forEach(station => {
    const m = getStationMetrics(station);
    const card = document.createElement('div');
    card.className = `station-card status-${m.status} ${state.selectedStationId === station.id ? 'selected' : ''}`;

    const barPct = Math.max(3, Math.min(100, (m.minMoisture / 32) * 100));
    const barColor = m.status === 'critical' ? '#ef4444' : (m.status === 'warning' ? '#f59e0b' : '#22c55e');

    card.innerHTML = `
      <div class="station-top">
        <div class="station-name">
          <span class="zone-tag" style="background:${station.highlightColor}">${station.id}</span>
          <span>${station.groupName}</span>
        </div>
        <span class="status-chip ${m.status}">${m.statusLabel}</span>
      </div>
      <div class="station-metrics">
        <span>💧 土濕：<b>${station.sensors[0].moisture}%</b> / <b>${station.sensors[1].moisture}%</b></span>
        <span>🌡 ${m.avgTemp.toFixed(1)}°C</span>
      </div>
      <div class="station-bar">
        <div class="station-bar-fill" style="width:${barPct}%; background:${barColor}"></div>
      </div>
    `;
    card.addEventListener('click', () => selectStation(station.id, true));
    listEl.appendChild(card);
  });
}

function renderDetailPanel() {
  const panel = document.getElementById('detail-panel');
  const station = state.stations.find(s => s.id === state.selectedStationId);
  if (!station) {
    panel.classList.add('collapsed');
    return;
  }
  panel.classList.remove('collapsed');

  const m = getStationMetrics(station);
  document.getElementById('detail-title').textContent = `${station.id} ｜ ${station.groupName}`;

  let advice = '';
  if (m.status === 'critical') {
    advice = `🚨 <b>急需補水警戒</b>：本區最低土壤含水率僅 <b>${m.minMoisture.toFixed(1)}%</b>（低於警戒值 ${state.criticalThreshold}%），建議優先開啟本排滴灌／噴灌補水，避免${station.crop}根系缺水受損。`;
  } else if (m.status === 'warning') {
    advice = `⚠️ <b>建議安排補水</b>：本區最低含水率為 <b>${m.minMoisture.toFixed(1)}%</b>（低於建議值 ${state.warningThreshold}%），可安排近期巡檢並適量補水。`;
  } else {
    advice = `✅ <b>水分狀態良好</b>：本區雙感測點含水率皆維持在 <b>${m.minMoisture.toFixed(1)}%</b> 以上，暫無急迫補水需求。`;
  }

  const sensorsHtml = station.sensors.map((s, idx) => `
    <div class="sensor-subcard">
      <div class="sensor-subhead">
        <strong>${s.name}</strong>
        <span class="ssid-tag">${s.ssid}</span>
      </div>
      <div class="sensor-time">更新時間：${s.updatedAt}</div>
      <div class="sensor-grid">
        <div class="metric-box">
          <span>土壤濕度</span>
          <strong style="color:${s.moisture < state.criticalThreshold ? '#fca5a5' : (s.moisture < state.warningThreshold ? '#fcd34d' : '#86efac')}">${s.moisture.toFixed(1)}%</strong>
        </div>
        <div class="metric-box">
          <span>土壤溫度</span>
          <strong>${s.temp.toFixed(1)}°C</strong>
        </div>
        <div class="metric-box">
          <span>電導率 EC</span>
          <strong>${s.ec.toFixed(2)}</strong>
        </div>
      </div>
      <div class="slider-group" style="margin-bottom:0">
        <div class="slider-label">
          <span>模擬調整含水率</span>
          <strong>${s.moisture.toFixed(1)}%</strong>
        </div>
        <input type="range" class="sim-moisture-slider" data-idx="${idx}" min="0" max="40" step="0.5" value="${s.moisture}" />
      </div>
    </div>
  `).join('');

  const linkBtn = station.dashboardUrl
    ? `<a class="btn btn-ghost" style="display:block;text-align:center;text-decoration:none;width:100%;margin-top:6px;" href="${station.dashboardUrl}" target="_blank" rel="noopener noreferrer">🔗 開啟對照組小主機 Pro（${station.hostId || 'tb2952'}）</a>`
    : '';

  document.getElementById('detail-content').innerHTML = `
    <div class="advice-box ${m.status}">${advice}</div>
    <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;">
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
      station.sensors[idx].moisture = Number(e.target.value);
      updateAllVisuals();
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

function selectStation(stationId, shouldFly = false) {
  state.selectedEnvId = null;
  state.selectedStationId = stationId;
  renderStationList();
  renderDetailPanel();

  if (shouldFly) {
    const station = state.stations.find(s => s.id === stationId);
    if (station) {
      const p = getStationWorldPos(station);
      flyCameraTo(new THREE.Vector3(p.x + 12, 24, p.z + 24), new THREE.Vector3(p.x, 1.5, p.z));
    }
  }
}

function selectEnvStation(envId, shouldFly = false) {
  const envSt = state.environmentStations.find(e => e.id === envId);
  if (!envSt) return;
  state.selectedEnvId = envId;
  state.selectedStationId = null;
  renderStationList();

  const panel = document.getElementById('detail-panel');
  panel.classList.remove('collapsed');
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
          <strong style="color:#fcd34d">${s.temp.toFixed(1)}°C</strong>
        </div>
        <div class="metric-box">
          <span>相對濕度</span>
          <strong style="color:#7dd3fc">${s.humidity.toFixed(1)}%</strong>
        </div>
        <div class="metric-box">
          <span>光照度</span>
          <strong style="color:#fde047">${Math.round(s.lux).toLocaleString()}</strong>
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
    <div style="font-size:11.5px;color:#94a3b8;margin-bottom:8px;">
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

// 若部署於 GitHub Pages，直接從 raw.githubusercontent.com 讀取 main 最新 sensors.json，
// 避免 GitHub Actions 用 GITHUB_TOKEN 推送時未觸發 Pages 重編譯而讀到舊快取
function getRemoteSensorsUrl() {
  const host = window.location.hostname || '';
  if (host.endsWith('.github.io')) {
    const owner = host.replace(/\.github\.io$/, '');
    const repo = (window.location.pathname || '').split('/').filter(Boolean)[0];
    if (owner && repo) {
      return `https://raw.githubusercontent.com/${owner}/${repo}/main/data/sensors.json?t=${Date.now()}`;
    }
  }
  return `./data/sensors.json?t=${Date.now()}`;
}

async function fetchLatestStaticSensors() {
  const primaryUrl = getRemoteSensorsUrl();
  try {
    const r = await fetch(primaryUrl, { cache: 'no-store' });
    if (r.ok) return await r.json();
  } catch {}
  const fallback = await fetch(`./data/sensors.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!fallback.ok) throw new Error(`載入數據失敗 (HTTP ${fallback.status})`);
  return await fallback.json();
}

async function triggerLiveSync() {
  const btn = document.getElementById('btn-sync-live');
  if (!btn || btn.disabled) return;
  const origText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ 同步中...';

  try {
    let freshSnapshot = null;
    let modeLabel = '';

    if (state.liveSyncAvailable) {
      // 本機 server.js 模式：直接即時登入 3 套 Webduino 系統抓最新資料
      const res = await fetch('/api/sync', { method: 'POST' });
      const payload = await res.json();
      if (!res.ok || !payload.ok || !payload.data) {
        throw new Error(payload.error || `HTTP ${res.status}`);
      }
      freshSnapshot = payload.data;
      const r = payload.report || {};
      const okCount = [r.agrikit?.ok, r.b1Pro?.ok, r.ctrlPro?.ok].filter(Boolean).length;
      modeLabel = `已即時同步 ${okCount}/3 套系統（最新偵測：${freshSnapshot.capturedAt}）`;
    } else {
      // GitHub Pages 靜態模式：直接讀取 main 分支最新的 sensors.json（免等 Pages 重建）
      freshSnapshot = await fetchLatestStaticSensors();
      modeLabel = `已重新載入最新雲端數據（偵測時間：${freshSnapshot.capturedAt}）`;
    }

    rawSnapshot = freshSnapshot;
    state.stations = structuredClone(rawSnapshot.stations);
    state.environmentStations = structuredClone(rawSnapshot.environmentStations);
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
  document.getElementById('btn-jump-b1').addEventListener('click', () => openEnvShortcut('B1_ENV'));
  document.getElementById('btn-jump-ctrl-lux').addEventListener('click', () => openEnvShortcut('CTRL_ENV'));

  document.getElementById('btn-close-detail').addEventListener('click', () => {
    document.getElementById('detail-panel').classList.add('collapsed');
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
    impMsg.style.color = '#86efac';
    impMsg.textContent = '✅ 已還原為 2026-12-07 09:47 樂農系統實測數據。';
  });

  document.getElementById('btn-apply-import').addEventListener('click', () => {
    try {
      const parsed = JSON.parse(impText.value);
      if (!Array.isArray(parsed) || !parsed[0]?.sensors) {
        throw new Error('格式不符，請維持 stations 陣列結構。');
      }
      state.stations = parsed;
      updateAllVisuals();
      impMsg.style.color = '#86efac';
      impMsg.textContent = '✅ 已套用最新感測數據並重繪 3D 補水熱區！';
    } catch (err) {
      impMsg.style.color = '#fca5a5';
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

async function bootstrap() {
  // 偵測是否為本機支援即時同步的伺服器
  try {
    const capRes = await fetch('/api/capabilities', { cache: 'no-store' });
    if (capRes.ok) {
      const cap = await capRes.json();
      state.liveSyncAvailable = Boolean(cap.liveSync);
    }
  } catch {}

  rawSnapshot = await fetchLatestStaticSensors();
  state.stations = structuredClone(rawSnapshot.stations);
  state.environmentStations = structuredClone(rawSnapshot.environmentStations);

  initScene();
  buildSensorObjects();
  bindUI();
  updateAllVisuals();
  animate();

  // GitHub Pages 雲端模式每 5 分鐘自動靜默刷新最新數據（同事開著監控螢幕免手動按 F5）
  if (!state.liveSyncAvailable) {
    setInterval(async () => {
      try {
        const latest = await fetchLatestStaticSensors();
        if (latest?.capturedAt && latest.capturedAt !== rawSnapshot?.capturedAt) {
          rawSnapshot = latest;
          state.stations = structuredClone(rawSnapshot.stations);
          state.environmentStations = structuredClone(rawSnapshot.environmentStations);
          updateAllVisuals();
        }
      } catch {}
    }, 5 * 60 * 1000);
  }
}

bootstrap();
