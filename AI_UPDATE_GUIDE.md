# 日本鐵路到站提醒網站：AI 操作指南

本指南記錄 `japan-train-reminder` 專案已驗證的工作方式，供協助維護本專案的 AI 閱讀。它是專案操作說明，不代表 Manus、Cloudflare 或 GitHub 的官方政策，也不會替讀者帳戶建立任何登入或部署權限。

## 這個專案是甚麼

正式網站是 <https://japan-train-reminder.pages.dev/>，Cloudflare Pages 專案名稱為 `japan-train-reminder`，正式部署分支標記為 `main`。網站目的是在使用者乘車時，依列車路線與停站資料，在目的站前提醒。車票 OCR 只是設定行程的入口，不是完整功能；修改時要檢查「讀票或輸入 → 確認起點、目的地、路線及停站 → 使用者確認上車 → 前景定位或手動報站 → 提前提醒」是否仍然接得起來。

本專案目前以 Next.js 靜態匯出產生 `out/`，再用 Cloudflare Pages Direct Upload 發布。`README.md` 說明本機開發、測試及網站限制；`TODO.md` 和專案外的 `japan-train-reminder-release.md` 記錄需求、驗收及發布證據。改功能前先看這些文件與目前程式碼，不要只憑舊對話或本指南推測現況。

## 使用者已授權的範圍

使用者已明確授權直接更新既有正式網址；一般網站功能與介面更新不必每次再請使用者重複批准。這是使用者對本專案工作範圍的授權記錄，不是 Cloudflare 技術憑證，也不表示另一個 AI 帳戶已登入 Cloudflare。收到新的明確指示時，以使用者最新指示為準。

這份授權限於日常維護既有網站。更換正式網域、刪除專案或資料、變更帳戶安全設定等會大幅改變服務或難以復原的操作，不屬一般網站更新；需要先說明影響並取得相應確認。不要因為帳戶沒有權限而要求使用者把 API token 貼在對話或寫進 Git。

## 哪些存取權限分開計算

公開網站可供任何人瀏覽，這不代表瀏覽者有權部署。GitHub 原始碼庫和 Cloudflare Pages 是兩個不同的存取邊界，各帳戶的連線、登入 session、connector、token 與授權不會自動共用。

- **查看程式碼：**先確認 GitHub repository 是否公開，以及目前工作環境能否讀取。若為私人 repository，需由使用者或管理員授予該 GitHub 帳戶讀取權限，或提供可讀的程式副本。
- **修改本機工作副本：**只要目前環境已有專案檔案，便可在該工作副本修改及測試；這本身不需要 Cloudflare 部署權限。
- **推送 GitHub：**需要對該 repository 的寫入權限與可用的 GitHub 連線。寫檔、commit、push 是不同動作；本指南的文件任務不要求 commit 或 push。不要把既有工作樹的所有修改一次加入提交。
- **部署 Cloudflare Pages：**要有能操作正確 Cloudflare 帳戶及 `japan-train-reminder` 專案的登入或 connector。以 Cloudflare API 建立部署時，官方文件要求 `Pages Write` 權限；只有可讀公開網站或 GitHub 原始碼不足以部署。[2] [3]
- **API 憑證：**如環境沒有已授權的 Cloudflare connector 或安全保存的 token，應明確指出缺少的是該 Cloudflare 帳戶／Pages 專案的部署授權。不要索取明文 secret、把 token 寫進 repository，亦不要嘗試繞過權限。Cloudflare 建議以 API token 作 API 授權，並把需要長期使用的 token 存為 secret。[2] [3]

若缺少部署權限，仍可完成程式檢查、建立變更或提供 patch。請清楚說明尚未發布，並指出需要哪一項存取權限；可請有權限的使用者代為發布。不要籠統地說整件事「做不到」。

## 本專案怎樣部署

Cloudflare 官方說明 Direct Upload 用於上傳已建置的網站資產；它可以使用 Wrangler 或儀表板上傳。Pages API 也明確支援由 Git branch 或 Direct Upload manifest 建立部署，Direct Upload 的 manifest 對應檔案路徑及內容 hash。[1] [2]

本專案使用 Direct Upload，不應假設「推送 GitHub 就會自動更新正式網站」。Git 整合是另一種 Cloudflare Pages 建置流程，會在已授權連接的 repository 有 push 時觸發建置；Direct Upload 則把已建置輸出送到 Pages。Cloudflare 亦說明，已採用 Git integration 的 Pages 專案不能之後切換成 Direct Upload。請在任何發布前確認目標專案實際採用的方式。[1] [4]

本專案曾成功使用 50 項靜態資產的 manifest 部署；現有發布紀錄所用路徑以 `/` 開頭。Cloudflare API 文件的示例使用一般相對路徑。若沿用本專案的 Direct Upload 程序，勿自行改寫路徑格式或 hash 規則；先確認該程序預期的 manifest 格式，再以 preview 和實際資產核對驗證。[2]

## 修改後的檢查順序

1. **先看工作樹和需求。**讀取 `README.md`、相關程式碼、測試、`TODO.md` 及發布紀錄。執行 `git status --short`，辨認原本就存在的修改和未追蹤檔案。這個工作副本曾有多項未提交的應用程式修改；不要用 checkout、reset、clean 或全目錄覆寫清掉它們。只改完成任務所需檔案。
2. **理解功能，不以表面輸出代替目的。**改票面辨識時，驗證辨識結果能否接成正確行程；改路線或提醒時，確認停站依據、方向、提醒點及失敗備援。專案目前不宣稱全日本自動轉乘規劃，不應把同名車站當成已驗證轉乘，也不應把 OCR 文字讀出來就當成完成乘車提醒功能。
3. **跑本機檢查。**安裝依賴可用 `npm ci`。執行 `npm test`、`npx tsc --noEmit`，並以 `JTR_EXPORT=1 npm run build` 產生 Cloudflare 靜態匯出。成功輸出應在 `out/`。若依賴、Node 版本或建置方式已改，先以目前 `package.json` 與 README 為準。
4. **先部署 preview。**在有 Cloudflare 專案部署權限時，使用 Direct Upload 發布 preview branch，檢查頁面載入、瀏覽器 console、實際主要使用流程、手機窄屏及重要靜態資產。Preview 可用來驗證候選版本，不代表正式版已更新。
5. **再更新 production。**部署前重新確認 Cloudflare 上最新正式 deployment，避免覆蓋其他人剛發布的版本。把正式更新指向此專案的正式設定（目前記錄為 `main`），確認 API 回覆成功和正式網址指向新 deployment。不要為了方便把工作樹內容謊稱為已 commit；Direct Upload 可以是外部部署，不等於 GitHub push 或 Manus checkpoint。
6. **逐檔核對正式資產。**對照本機最終 `out/` 與 production URL 的檔案清單；檢查 HTTP 狀態、下載完整性及內容 hash，並確認 JavaScript、MJS、WASM 等適用 MIME type。只看首頁 HTTP 200 或 Cloudflare 顯示 deploy success，不能取代資產核對與功能檢查。保留上一個可用 deployment 的識別資料，方便必要時回滾。

本機常用檢查命令如下：

```sh
npm ci
npm test
npx tsc --noEmit
JTR_EXPORT=1 npm run build
```

## 已有的部署與驗收證據

截至 2026-12-02，正式網站最新記錄的部署 ID 為 `f3a4112e-b357-41f0-95f3-b206d7124665`，preview ID 為 `ff9fd282-da9a-4d98-bcbf-b0017c9d5222`。Cloudflare 回報正式部署為 `production/main/deploy success`。這些是發布紀錄中的實測資料，不保證讀者帳戶現在仍有相同登入狀態，也不代替發布前重新查詢最新部署。

最近一輪完成 150 項 Vitest 測試、TypeScript、靜態匯出 build 及 `git diff --check`。Preview 和正式站以 Chromium 行動視口 320、360、375、393、414、430、768px 檢查，沒有水平溢出；亦驗證了重置操作。這代表當時的瀏覽器驗收，不代表所有手機、地下區間 GPS 或背景執行都保證正常。實際乘車及所有手機型號尚未全面測試，修改相關功能時要保留此限制。

正式站的 50 項資產逐項完成 HTTP、SHA-256 及適用 MIME 核對。曾有一個大小為 16,559,278 bytes 的 OCR recognition model 下載超時；延長等待後，檔案完整以 HTTP 200 下載，MD5 與 manifest 相同，最終 50/50 核對通過。這表示一次傳輸逾時本身不足以證明模型壞掉或不能發布；應檢查狀態、實際大小與 hash，必要時用較長 timeout 重試。也不能因為第一次失敗就跳過該資產驗證。Cloudflare Direct Upload 的 Wrangler 文件列出每檔 25 MiB 上限及 20,000 檔上限；本專案上述模型檔低於該單檔上限。[1]

此前的正式 Direct Upload 使用 `commit_dirty=true`，Git HEAD 為 `c70ba2256114949df7163ce8e0b527209d34d2f0`，沒有建立 Git commit、push 或 Manus checkpoint。這是部署 metadata 對工作樹狀態的標記，不是額外授權，也不是把 Git 歷史改寫成已提交。最新工作樹狀態仍須在實際環境重新檢查。

## 不能假設或略過的事

- 上傳程式檔、提供公開網址或能讀取 GitHub，都不等於取得 Cloudflare 部署權限。
- 本機新增的 `AI_UPDATE_GUIDE.md` 不會自動出現在另一個 AI 帳戶。要讓對方讀取，需把它加入可供對方存取的 GitHub repository，或直接把檔案交給對方；本次不會自動 commit 或 push。
- 不要假設 Cloudflare 仍指向本機這份程式碼、GitHub push 會觸發 Direct Upload，或本機最新 build 就是 production 最新內容。每次都要查實。
- 不要把「部署成功」等同於使用者流程正確。測試要覆蓋真正的行程與提醒功能，不能只測首頁、OCR 字串或 build。
- 不要假設路線資料代表列車停站、同名站代表可轉乘、票面日期代表當日班表，亦不要把前景 GPS 的結果說成鎖屏或地下隧道也有保證。以 README 的限制為準。
- 不要覆寫或丟棄既有 dirty worktree。除非使用者另有指示，不要因為文件任務而部署、commit、push 或改動其他應用程式檔案。
- 不要把臨時下載逾時、單一請求的 403 或一個失敗測試直接概括成整個專案無法部署。保留錯誤證據，找出具體失敗資產／權限／測試，再用有限次數的合理重試驗證；不得繞過授權或安全檢查。

## 官方參考資料

[1]: https://developers.cloudflare.com/pages/get-started/direct-upload/ "Cloudflare Pages Direct Upload"
[2]: https://developers.cloudflare.com/api/resources/pages/subresources/projects/subresources/deployments/methods/create/ "Cloudflare API Create a Pages deployment"
[3]: https://developers.cloudflare.com/pages/configuration/api/ "Cloudflare Pages REST API"
[4]: https://developers.cloudflare.com/pages/configuration/git-integration/ "Cloudflare Pages Git integration"
