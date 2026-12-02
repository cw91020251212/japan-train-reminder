# 地圖引擎

此目錄取自官方 npm `leaflet@1.9.4` 發行包的 dist（leaflet.js、leaflet.css、images）及 LICENSE，固定為穩定版 1.9.4。網站同源載入，不依靠額外 JavaScript CDN；不要混用 2.0 beta API。官方 API：https://leafletjs.com/reference-1.9.4.html 。

地圖底圖由一般瀏覽器互動載入 https://tile.openstreetmap.org/{z}/{x}/{y}.png ，介面保留可見 © OpenStreetMap contributors。使用規則：https://operations.osmfoundation.org/policies/tiles/ 。不預抓、離線下載或關閉瀏覽器 Referer／正常快取。自動平移縮放驗收必須攔截底圖請求，不向 OSM 批量抓 tiles；底圖服務沒有 SLA，讀取失敗仍顯示本網站車站／鐵路線。

鐵路圖形和站點身份沿用 `/data/lines.json`、`/data/stations.json`；車站和路線來源／授權见 `/data/README.md`，並非 Leaflet 或 OSM 提供的列車停站／行程規劃。
