# 大林薯光案場 — 3D 太陽能追日陣列與土壤補水可視化系統

使用 **Three.js** 打造的農電共生 3D 監控儀表板，對齊工程配置圖（20 排單軸追日陣列，編號 Col 20 → Col 1），結合樂農系統 5 組核心土壤感測點位（`B2 / C12 / D7 / E12 / F2`）進行 IDW 補水熱區可視化。

## 功能特色
- **20 排單軸追日陣列**：支援東（右）→ 西（左）日照軌跡與光電板傾角、動態陰影及透明度透視。
- **IDW 補水熱區**：提供「最乾點優先 / 平均土濕 / 土壤溫度 / 電導率 EC」模式與自訂補水門檻。
- **零外部相依靜態架構**：所需 Three.js 模組已內建於 `vendor/three/`，直接推上 **GitHub Pages** 即可免編譯上線。

## 本機啟動
直接雙擊 `啟動3D監控.bat`，或於終端機執行：
```bash
node server.js
```
接著開啟瀏覽器前往 `http://127.0.0.1:3456`。

## 部署至 GitHub Pages
1. 在 GitHub 建立新 Repository（建議使用 Public，或企業版 Private）。
2. 將本目錄推送至 `main` 分支。
3. 進入該 Repository 的 **Settings → Pages → Build and deployment**：
   - Source 選擇 **Deploy from a branch**
   - Branch 選擇 **`main`**、資料夾選擇 **`/ (root)`** → 點擊 **Save**。
4. 等待約 30 秒～1 分鐘即可取得 `https://<您的帳號>.github.io/<專案名稱>/` 分享給同事使用。
