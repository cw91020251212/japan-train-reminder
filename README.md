# 終點前提醒

日本搭車用的站前提醒網頁應用。畫面開著時，依列車位置與路線資料在目的站前提醒；地下區間的定位不保證可用。

## 本機使用

需求：Node.js 20 或更新版本。

```sh
npm ci
npm run dev
```

測試：

```sh
npm test
```

## Cloudflare Pages 靜態建置

此應用可用 Next.js 靜態匯出部署：

```sh
JTR_EXPORT=1 npm run build
```

建置輸出位於 `out/`。目前 Pages 專案使用 Direct Upload；更新時需重新建置並上傳 `out/`。
