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
2. **理解功能，不以表面輸出代替目的。**改票面辨識時，驗證辨識結果能否接成正確行程；改路線或提醒時，確認停站依據、方向、提醒點及失敗備援。專案目前只宣稱有限度自動轉乘（最多 2 次、步行 ≤800 米、目錄有連續路段），不應把同名車站當成已驗證轉乘，也不應把 OCR 文字讀出來就當成完成乘車提醒功能。
3. **跑本機檢查。**安裝依賴可用 `npm ci`。執行 `npm test`、`npx tsc --noEmit`，並以 `JTR_EXPORT=1 npm run build` 產生 Cloudflare 靜態匯出。成功輸出應在 `out/`。若依賴、Node 版本或建置方式已改，先以目前 `package.json` 與 README 為準。
4. **先部署 preview。**在有 Cloudflare 專案部署權限時，使用 Direct Upload 發布 preview branch，檢查頁面載入、瀏覽器 console、實際主要使用流程、手機窄屏及重要靜態資產。Preview 可用來驗證候選版本，不代表正式版已更新。
5. **再更新 production。**部署前重新確認 Cloudflare 上最新正式 deployment，避免覆蓋其他人剛發布的版本。把正式更新指向此專案的正式設定（目前記錄為 `main`），確認 API 回覆成功和正式網址指向新 deployment。不要為了方便把工作樹內容謊稱為已 commit；Direct Upload 可以是外部部署，不等於 GitHub push 或 Manus checkpoint。
6. **逐檔核對正式資產。**對照本機最終 `out/` 與 production URL 的檔案清單；檢查 HTTP 狀態、下載完整性及內容 hash，並確認 JavaScript、MJS、WASM 等適用 MIME type。只看首頁 HTTP 200 或 Cloudflare 顯示 deploy success，不能取代資產核對與功能檢查。保留上一個可用 deployment 的識別資料，方便必要時回滾。
7. **不要把畫面仍有按鈕當成底層功能完整。**2026-12-02 的 OCR 事故中，受損 production manifest 只有 26 檔，首頁與 OCR 按鈕仍在，但 PP-OCRv5 偵測／辨識 ONNX、字典及 ONNX Runtime MJS／WASM 不在正式資產清單；本機 `public/` 有檔案，不代表 Direct Upload 已把它們發布。從另一版本取檔案時，應合併需要保留的新功能（例如 route-map）與 OCR 執行依賴，不能把較小的部署 manifest 當成整個網站的完整輸出。
8. **建置後做依賴清單比對。**逐一讀取 OCR worker、recognizer 與頁面所引用的模型、字典、MJS、WASM 路徑；確認每個路徑都存在於最終 `out/`，並且在上傳 manifest 中恰有對應檔案。部署 preview 和 production 後，對這些 URL 核對 HTTP 200、完整大小、hash 和 MIME；漏一項都不可視為 OCR 已修好。
9. **對正式站跑真正的使用流程。**以已知測試車票在 production 操作「選相片 → OCR → 起訖站／列車資料 → 停站列表 → 提醒點」；確認結果可形成可核對的行程，而不只是顯示 OCR 字串。記錄測試票辨識結果，避免只靠首頁、編譯成功或 preview 測試推定正式版正常；驗收時不要啟動真實 GPS 提醒。

本機常用檢查命令如下：

```sh
npm ci
npm test
npx tsc --noEmit
JTR_EXPORT=1 npm run build
```

## 已有的部署與驗收證據

截至 2026-12-02 本次 OCR 修復後，最新正式部署 ID 為 `a3f21a4a-1c0a-49a0-8261-c1ef6a83e9de`，preview ID 為 `c12923e9-e9bc-40f7-a97e-0e49f231e2e2`；Cloudflare 回報正式部署為 `production/main/deploy success`。先前受損部署為 `6b4b22dd-2ca9-49cc-ae82-1b24369b02ab`，上一個 OCR 正常正式部署為 `f3a4112e-b357-41f0-95f3-b206d7124665`。這些是發布紀錄中的實測資料，不保證讀者帳戶現在仍有相同登入狀態，也不代替發布前重新查詢最新部署。

最近一輪完成 150 項 Vitest 測試、TypeScript、靜態匯出 build 及 `git diff --check`。Preview 和正式站以 Chromium 行動視口 320、360、375、393、414、430、768px 檢查，沒有水平溢出；亦驗證了重置操作。這代表當時的瀏覽器驗收，不代表所有手機、地下區間 GPS 或背景執行都保證正常。實際乘車及所有手機型號尚未全面測試，修改相關功能時要保留此限制。

正式站的 50 項資產逐項完成 HTTP、SHA-256 及適用 MIME 核對。曾有一個大小為 16,559,278 bytes 的 OCR recognition model 下載超時；延長等待後，檔案完整以 HTTP 200 下載，MD5 與 manifest 相同，最終 50/50 核對通過。這表示一次傳輸逾時本身不足以證明模型壞掉或不能發布；應檢查狀態、實際大小與 hash，必要時用較長 timeout 重試。也不能因為第一次失敗就跳過該資產驗證。Cloudflare Direct Upload 的 Wrangler 文件列出每檔 25 MiB 上限及 20,000 檔上限；本專案上述模型檔低於該單檔上限。[1]

此前的正式 Direct Upload 使用 `commit_dirty=true`，Git HEAD 為 `c70ba2256114949df7163ce8e0b527209d34d2f0`，沒有建立 Git commit、push 或 Manus checkpoint。這是部署 metadata 對工作樹狀態的標記，不是額外授權，也不是把 Git 歷史改寫成已提交。最新工作樹狀態仍須在實際環境重新檢查。

## 不能假設或略過的事

- 上傳程式檔、提供公開網址或能讀取 GitHub，都不等於取得 Cloudflare 部署權限。
- 本機新增或修改的文件不會自動出現在另一個 AI 帳戶。要讓對方讀取，需明確提交並推送到對方可存取的 GitHub repository，或直接交付檔案；push 前只 stage 使用者指定的檔案，不可順手把 dirty worktree 其他修改一併提交。
- 不要假設 Cloudflare 仍指向本機這份程式碼、GitHub push 會觸發 Direct Upload，或本機最新 build 就是 production 最新內容。每次都要查實。
- 不要把「部署成功」等同於使用者流程正確。測試要覆蓋真正的行程與提醒功能，不能只測首頁、OCR 字串或 build。
- 不要假設路線資料代表列車停站、同名站代表可轉乘、票面日期代表當日班表，亦不要把前景 GPS 的結果說成鎖屏或地下隧道也有保證。以 README 的限制為準。
- 不要覆寫或丟棄既有 dirty worktree。除非使用者另有指示，不要因為文件任務而部署、commit、push 或改動其他應用程式檔案。
- 不要把臨時下載逾時、單一請求的 403 或一個失敗測試直接概括成整個專案無法部署。保留錯誤證據，找出具體失敗資產／權限／測試，再用有限次數的合理重試驗證；不得繞過授權或安全檢查。

## 事故復盤：2026-12-02 OCR 資產遺漏

這次失誤不是 OCR 程式被刪掉，而是 Cloudflare Pages Direct Upload 使用了只有 26 檔的 manifest。首頁與 OCR 按鈕仍然存在，PP-OCRv5 偵測／辨識模型、字典及 ONNX Runtime MJS／WASM 卻沒有被上傳；本機 `public/` 裡有資產，不能代表正式網站也有。結果是介面看似完整，實際 OCR 無法載入執行所需檔案。另一版本加入 route-map 時，採用它的 manifest 卻沒有把仍需要的 OCR 資產一起帶上，這正是本次要記住的部署疏漏。

沒有退回舊版：route-map 版本頁面與資料加上上一個 OCR 正常版本的執行資產，合併為 64 檔 manifest。受損 production 是 `6b4b22dd-2ca9-49cc-ae82-1b24369b02ab`，修復 preview 是 `c12923e9-e9bc-40f7-a97e-0e49f231e2e2`，修復 production 是 `a3f21a4a-1c0a-49a0-8261-c1ef6a83e9de`。正式站 11 項關鍵 URL 全部通過 HTTP／大小／MIME／MD5 核對；原始測試車票 E2E 成功讀出品川→静岡、KODAMA 663、14:34→15:51、七個停站及三島提醒點。

下次遇到 Direct Upload、回退或跨版本合併，必須先盤點**目前正式版的所有功能依賴**，再比對最終 `out/`、manifest 與版本差異；不得只挑最新或檔案較少的 manifest 直接發布。至少逐項確認 OCR 模型、字典、runtime wrapper、WASM，以及 route-map 頁面／程式／資料都在最終輸出及 manifest 中；preview 與 production 都要檢查資產，production 還要用已知車票走完整流程。首頁 200、按鈕可見、build 成功或 Cloudflare 顯示 deploy success，任何一項都不能單獨當作功能驗收。若有一項關鍵資產或 E2E 未通過，停止宣布完成，修正 manifest 後重驗；保留最近可回滾的正式 deployment。

## 2026-12-02 19:49 日本功能恢復後的版本

本輪已把原工作樹保留但從未提交的日本改進，以最新含香港版的 GitHub `cd1a744` 為基底合併；應用程式及完整依賴已提交、推送為 `d616447d0fed6a39461efc85fffb0e333cfb5c06`。恢復 OCR 接成行程、金額票只補下車站、下車站選單、實際停站與正反方向、GPS 失敗手動接續、重新試／重置，以及手機圓角、dock 邊界及折疊資訊。香港版路線資料不回退；另外修正特殊站標籤令下一站「到達」掣消失的原有問題，標籤和按鈕現可並存。

路線圖曾只存在某次 Direct Upload 而未在 GitHub 中；本輪从可核對的舊正式部署收回 `/route-map/`、`/data/`、`/railmap-launcher.js` 及路線圖 Tesseract 資產，存入 `public/` 並隨提交保存。返回主頁會選日本版，保留唯一站名／公司／路線候選限制；重置解除該限制。主頁車票 OCR 使用 PP-OCRv5，路線圖相片 OCR 使用 Tesseract，不可互相當作已替代全部依賴。

本輪 preview `84403ba6-afe5-4279-9078-00e3663a2531` 通過後，發布 production `367c2898-de4b-4e76-8ffa-4c1e2ce33b0f`（2026-12-02T11:47:12Z，production/main/deploy success），Cloudflare canonical production 已指向此版本。發布前核對的上一個正式部署是 `506a126b-7386-40a7-9cd7-dbf05a7e8330`，保留可回滾。兩邊採完全相同的 61 檔機器生成 manifest，HTTP、MD5／SHA-256、適用 MIME 各 61/61 通過；61 是本輪 build 的實際檔案數，不是以檔案較少為目標，也不可硬編碼為未來版本的完整性標準。

156 項 Vitest、TypeScript 與靜態匯出通過。原始品川→静岡票在正式站讀出 KODAMA 663，模擬 N02 軌跡 GPS 後三島只發一次提醒／三次蜂鳴 API 呼叫，静岡結束並停止 watch；金額票選四ツ谷、改目的站重新核對停站、重置、路線圖唯一候選與香港同線／轉車路段均實際互動通過。Preview 與正式站的 320、360、375、393、414、430、768px 均無水平溢出，dock／停止掣在視口內，欄位圓角保留。這些是瀏覽器模擬驗收，沒有真實乘車或地下／背景定位保證。照片未上傳公開資產，通知與音效均用測試 API 截取，未發真實外部通知。

原本 `/home/ubuntu/work/japan-train-reminder` 未提交及未追蹤內容完全保留；恢復在隔離副本完成，沒有 reset、clean 或覆寫原工作樹。官方 OCR 字典最後的空白符及原廠授權檔尾端換行原樣保留，不應為通過一般 whitespace lint 改壞字典或資產 hash。另有建置／開發工具依賴 audit 警告尚未在本輪主版本升級；靜態部署不包含 Vitest 開發伺服器，後續依賴升級應另行測試，不執行無檢查的 `npm audit fix --force`。

## 官方參考資料

[1]: https://developers.cloudflare.com/pages/get-started/direct-upload/ "Cloudflare Pages Direct Upload"
[2]: https://developers.cloudflare.com/api/resources/pages/subresources/projects/subresources/deployments/methods/create/ "Cloudflare API Create a Pages deployment"
[3]: https://developers.cloudflare.com/pages/configuration/api/ "Cloudflare Pages REST API"
[4]: https://developers.cloudflare.com/pages/configuration/git-integration/ "Cloudflare Pages Git integration"

## 2026-12-02 地圖直接揀站的維護方式

使用者已更正舊「用路線圖揀站」的理念：他不認識鐵路公司／路線，要求在有車站的地圖上直接點站。主頁現由 React `StationMapPicker` 同頁 dialog 載入 `/route-map/index.html`，用本機 Leaflet 1.9.4 顯示地理底圖、N02 原始鐵路折線及車站；城市／站名只供移動地圖，不先選公司。舊單線頁與相片辨識依賴保留在 `/route-map/line-browser.html` 的進階入口，layout 不再載入 DOM 注入／唯一公司路線鎖的 `railmap-launcher.js`。

地圖以 catalog 的 pathId + lineIndex 接回 routes.stations 座標，同名只在成員互相 300m 內合併，遠處同名分開。不能因 rideable=false 把站從地圖全隱藏；是否可 GPS／手動開始仍交原行程規則核對。未能由原資料連接座標的 rows 不在圖上虛構位置。地圖 payload 必須經 same-origin、exact iframe source 與 catalog ID／name／coordinate 驗證，選擇後只更新目的站及身份，保留 ocrResult，沒有自行啟動 GPS。地圖選起站的行程明確標示為「地圖行程」，不是 OCR。

若票面起站有相隔很遠的同名地點，不可聲稱已定位到票面起站附近；先要求在地圖確認同名起站地點，再保留該 ID 限制。改目的站或地理身份時要清除舊停站確認。地圖目的站身份亦需保留到「清起站／轉乘設定」及 nextRows／nextLeg，不可只留下 name 再以全國同名候選取代目的地。

底圖遵守 OSM 可見 attribution、正常瀏覽器 Referer／快取及不預抓規則；自動 pan／zoom 測試需攔截底圖請求。底圖失敗仍可見本機站點及鐵路線，但不是離線地圖。新增 map-picker、map-data、Leaflet CSS／JS／images／LICENSE、進階頁及原 OCR 全部資產均需進入機器生成 manifest，不能以固定檔案數或只查首頁判定完整。發布結果請以後續本輪實測紀錄為準。

### 地圖版已驗收的正式發布

應用提交 `38cec4bef3f6ec14282e592ce5622d4a239442ec` 已同步 GitHub main。Preview `74cd2e0e-c02b-4344-ab21-dfe5e6893e0d` 驗收後，用其完整 files manifest 建立 production `4da6dc0d-af51-4a6d-bd25-3d3450ee30b1`；Cloudflare 回報 production/main/deploy success（2026-12-02T13:55:22Z），canonical 指向此版本。發布前原正式版本仍為 `367c2898-de4b-4e76-8ffa-4c1e2ce33b0f`，保留可回滾。Preview 和原正式網址各 74/74 HTTP、MD5／SHA-256、MIME 通過，包含全部原 OCR／香港／進階頁依賴及新增 Leaflet／地圖資產；74 是此 build 的實際數量，不是之後可硬編碼的完整性標準。

181 項 Vitest、TypeScript、靜態匯出通過。主流程在正式站驗證金額票代々木保留→圖上點四ツ谷→手動千駄ヶ谷提前兩站提醒；改原票下車站為掛川後保留品川及原列車顯示，但舊停站依據不沿用。全 8,180 地理圖點／8,887 catalog 身份通過父頁驗證，767 原始折線保留。掛川不同月台相隔約 134m，故同名分組採互相不超過 300m 的附近地點集合；這只保留可選的地理身份，不能當作轉乘、直達或停站證明。

320、360、375、393、414、430、768px 地圖／關閉／確認按鈕均不出界；Escape 可從 iframe 關閉，恢復頁面捲動；定位失敗不阻擋選站。同名府中確認徳島起站地點後保留其 ID；東京大久保清起站後仍不混入京都大久保，重置才解除身份。正式站亦重驗原 KODAMA 663 票→模擬 GPS 三島一次通知及三次蜂鳴 API 呼叫→静岡停止 watch，以及香港同線和两段轉乘的提醒。這是瀏覽器模擬，不是實乘、背景／地下定位或全日本自動轉乘保證。真實底圖僅做單次正常瀏覽；自動 pan／zoom 檢查攔截 OSM tiles，測試照片未加入公開資產，通知／音效為 instrumented API。

本輪程式修改均在 `japan-train-reminder-restore` 工作副本，不在原 dirty worktree 執行 reset、clean 或覆寫。逐檔及功能結果摘要保存於 `docs/map-picker-validation-2026-12-02.json`，供下一位維護者核對；後續只提交驗收文件不需要重新部署相同應用 build。

## 2026-12-03 選站後的下一步

使用者實際試用後指出地圖揀站似乎沒有開始、下一步或關閉操作。本輪重現了兩個問題：只選落車站、沒有起站時，主頁只有一句提示和公司／路線候選，沒有直接補站的操作；地圖 `min-height:120px` 會在橫向短屏把底部確認掣擠出 iframe。另有行程卡只在成功建置停站後才渲染開始掣，未完成設定時用戶看不到開始入口。

地圖點車站仍只是選取，不會自行啟動 GPS。底部改為「下一步：設定提醒」，確認後關閉地圖並接回主頁設定。只有落車站時顯示「在地圖揀上車站／拍車票帶入起站／選車票相片」。`StationMapPicker.purpose` 和 iframe 的 `select=origin` 用於補起站；必須保留已確認的目的地及 IDs，選好起站便返回，不要求重選落車站。只有文字目的地、沒有已確認地理身份時，不用補起站模式偷偷選一個同名落車地點。讀票補起站亦保留原地圖目的地，不能被票面到站覆蓋。

`TicketJourneyPanel` 保持開始掣可見且可按；缺資料或未核對時會先說明欠項並提供操作，不啟動 GPS。`data-journey-required` 指向仍欠的路段、停站或 GPS 核對，主頁固定「繼續設定／開始提醒」會帶到該項，完成後帶到 `data-start-ready="true"` 的可用開始掣。`journey.ts` 的停站、方向、幾何和至少三個停站名字的規則沒有放寬。GPS blocked 的已確認行程仍可手動報站，warn 必須確認平行線提示才開 GPS。

資料未能接成單一路段時，提供改起／落車站及「保留落車站，改用一般／轉乘設定」。後者重用 `discardTicket()`，清 OCR／起站、舊行程和轉乘確認，保留 `mapDestination.ids`；`mapGeneral` 明確區分此備援與仍欠起站的地圖行程。不可移除 `canRun` 的 `!journeyTicket` 來旁路停站核對，也不能把此備援稱為自動完成原起訖或全日本轉乘規劃。

地圖主區改為可縮小的 flex 高度；工具及底部操作列在極短畫面可自行捲動，關閉掣留在父頁標題列，`ResizeObserver` 在布局改變後校正 Leaflet 尺寸。不要重新加回會擠走確認掣的固定最小地圖高度。驗收除了常見直向寬度，亦須包含 852×393 和 667×320 橫向短屏、選中車站後的確認掣位置，以及只有目的站時能直接補起站的自然流程。

應用提交 `3c20a6c01b9305941368f138daf8be0159061a75` 已推送 GitHub main。Preview `17a75810-c78a-4ba5-8631-85a301f4c947` 完成 74/74 HTTP、MD5／SHA-256、MIME 及新地圖／讀票操作核對後，沿用其完整 files manifest 發布 production `a051a936-3fa1-421d-a530-321da6e8d427`（2026-12-02T18:20:51Z，production/main/deploy success），canonical 指向此版本，兩者 manifest 完全相同。發布前已核對 GitHub 和 canonical 未被其他人更動；上一版 `4da6dc0d-af51-4a6d-bd25-3d3450ee30b1` 保留可回滾。正式站最後逐檔及功能驗收結果會保存在 `docs/map-flow-validation-2026-12-03.json`。

正式網址最終 74/74 HTTP、MD5／SHA-256、MIME 通過，完整保留原 OCR、香港及地圖資產。186 項 Vitest、TypeScript 和靜態匯出通過；新增五項行程卡測試檢查缺起站、未知停站、無連續路段、太短路段及 GPS 警告時開始入口不消失亦不旁路核對。正式站以手機觸控圖點確認、福生落車→青梅上車→小作手動提前兩站提醒、明確按開始才建立 GPS watch／停止後清 watch、九種直／橫向視口及改一般設定保留目的地身份均通過。先揀四ツ谷再讀金額票仍保留四ツ谷及票面代々木；原 KODAMA 663 票模擬 GPS 在三島通知一次／蜂鳴三次、静岡結束並停止定位；香港同線及兩段轉乘提醒亦通過。這些是 Chromium 手機視口／觸控及模擬 GPS、通知、聲音 API 的驗收，未實際乘車，沒有背景、地下或所有手機型號的保證。測試票相沒有加入公開資產或上傳到應用伺服器。原 dirty worktree 沒有 reset、clean 或覆寫，短效上傳憑證已從專案外刪除。


## 2026-12-03 開始提醒無回應：修正與維護規則

使用者回報按「我已上車，開始這趟提醒」沒有反應。本輪用 393×852 手機觸控重現：未核對停站時按鈕是 HTML `disabled`，但舊 CSS 令 disabled 綠色主按鈕仍有 0.85 opacity，看起來可以按；即使強制觸控亦不會有任何事件。GPS 錯誤回到 idle 時，原訊息放在頁尾，容易離開目前視窗；`watchPosition()` 同步 throw 亦會令 GPS mode／interval 殘留而沒有錯誤；首次定位沒有回調時應用會無限顯示定位中。

現在開始入口一直可按，但未就緒時按下會顯示 `role=alert`，捲到所欠的起站／路段／停站／GPS 警告並提供對應操作。按鈕的 `data-start-ready` 表示是否可啟動，不能只憑按鈕 enabled 推斷 GPS 已核對。要修改固定 dock 導航時，優先找 `[data-journey-required]`，其次只找 `[data-ticket-start][data-start-ready="true"]`，不能用 `:not(:disabled)`，因為未就緒掣本身仍可按來查看原因。

有效開始才呼叫 GPS。畫面先顯示「正在等候定位，尚未確認列車位置」，ride 捲到視窗頂；首次無位置會由錯誤 callback 或 20 秒 watchdog 結束等待，不推進 matcher、不自動轉手動、不自動重試。沒有 geolocation API、定位拒絕、註冊 watch 同步 throw 均需清除計時器／watch、同步退出 GPS mode、保留已設定行程，並把醒目錯誤與明確「繼續已設定行程：手動報站」操作放在同一屏。選擇 GPS、停站核對及平行線警告仍需用戶親自確認；不可預勾或放寬兩站距離規則。optional AudioContext 建立／resume 失敗不可阻擋提醒。

驗收需以觸控測未核對的開始按鈕，確認 GPS 呼叫數仍為 0、錯誤能看見並可直接修正；有效開始後確認等待字樣在首屏、ride 可見，停下仍清理 watch。並覆蓋拒絕、unsupported、watch 同步 throw、長期無首 fix timeout、手動接續、GPS 警告未確認及設定不足分支。自動化要 stub geolocation／通知／聲音，不觸發真實外部定位或通知；build 與單元測試不代替實際視口檢查。


### 正式部署驗收（2026-12-03）

GitHub `main` 的應用程式提交為 `4997b05d40edefcbe60b67136974abd490da28da`。部署前確認 `origin/main` 與該提交一致，正式 canonical 仍為舊版 `a051a936-3fa1-421d-a530-321da6e8d427`。Preview `547feb1a-124b-4115-8fd2-041d9bdcf1bf` 驗收後，以相同完整 manifest 發布 production `6970cb55-37c2-46ba-b524-63d70c31984b`（production/main/deploy success）；canonical 已指向新版本，網址為 <https://6970cb55.japan-train-reminder.pages.dev>，正式 alias 為 <https://japan-train-reminder.pages.dev/>。上一個 production `a051a936-3fa1-421d-a530-321da6e8d427` 保留作回滾目標。

Production 完整 74/74 資產通過 HTTP、完整內容 hash（MD5／SHA-256）及適用 MIME 核對；沒有缺檔。正式 Chromium E2E 讀取原品川→静岡 KODAMA 663 車票，先在停站未核對時按開始並確認有可見回饋、GPS 呼叫數仍為 0；使用者明確確認後才建立 watch。模擬定位在三島只發一次提醒及三次蜂鳴呼叫，接續新富士、静岡，到站後清 watch；零 JS 例外、零 app POST。Production 地圖／手機流程共檢查九種直橫視口，確認地圖選站後下一步、確認及關閉操作仍在畫面內。拒絕定位、watch 同步 throw、首定位逾時與手動接續的瀏覽器 stub 分支在本輪驗收副本測過；production 特定 E2E 重點覆蓋未核對回饋、明確開始、提醒及停止。unsupported geolocation 未在實際瀏覽器 stub 流程單獨驗證。上述都是 Chromium 和模擬 API 驗收，不等於實際手機 OS 定位或實乘保證。


## 2026-12-03 起：Pages 單檔代理至 Workers 靜態資產

Cloudflare Pages Direct Upload 在本專案出現已知回歸：preview 只含 `index.html` 的單檔 manifest 可正常載入，但同一專案的新多檔 manifest（7 檔、2 檔、8 檔及 array 格式）雖然 API 回報 deploy success，所有路徑（包括 `/` 及 `/index.html`）均回 404。`check-missing` 證實 75 個 hash 全部存在；社群有相同報告，暫時沒有官方修復。為避免再依賴多檔 Pages manifest，現時正式架構改為：

1. Next 靜態輸出 `out/` 全量上傳至 Workers 靜態資產 Worker `japan-train-reminder-assets`（workers.dev 子網域 `buspulse-hk`）。此 Worker 沒有自訂程式，只使用 Cloudflare 靜態資產；`html_handling` 為 `auto-trailing-slash`，`not_found_handling` 為 `404-page`。
2. Pages 專案只部署一個 advanced-mode Worker，檔案在 `public/_worker.js`，Next 匯出時會複製到 `out/_worker.js`。它把所有 GET／HEAD 請求反向代理到 `https://japan-train-reminder-assets.buspulse-hk.workers.dev`，保留 pages.dev 網址；其他方法回 405。
3. Pages 部署 API 需要 `_worker.bundle` multipart 欄位，內容本身是另一個 multipart FormData（`metadata` JSON 加 `worker.js` 模組），不是把 `_worker.js` 當普通資產上傳。只上傳 `_worker.js` 資產的 deployment 會顯示 `uses_functions:false`，所有路徑 404。`manifest` 應為空物件 `{}`，因為 `_worker.js` 已由 bundle 提供。
4. 部署後必須確認 deployment 的 `uses_functions` 為 `true`，並對 preview 逐項核對 `out/` 的 75 個資產 HTTP／MD5；首頁第一次載入可能因大型 JS chunk 冷啟動失敗而未能水合，應 reload 後確認 `__reactFiber` 已掛上再驗收，不能把靜態 HTML 可見當成完成。

回滾：Pages 上一個完整正式部署 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留；如代理版本有問題，可用 Pages rollback API 或重新部署該版本。Workers 資產 Worker 可獨立回滾／更新，不影響 Pages 部署記錄。所有測試部署（`aa860ecd`、`97b863be`、`7dce760c` 及較早的 404 測試）驗收後可刪除，但不要刪 `6970cb55` 及最終 production deployment。

## 2026-12-03 沿線落車站面板

使用者不熟悉日本站名，要求在地圖揀起點後，直接看到起點所在路線的沿線車站，從中揀落車站，不必在全國地圖上找。本輪只做沿線落車站，轉車功能仍未實作，不要把它說成已完成轉車規劃。

`buildMapData` 現同時回傳 `routes` 及 `routesByPoint`：每條原始路線按 `line.stations` 的站序建立 `pointIds`，同一路線重複經過的合併站只保留一次；跨線共站的同一個 point 會索引到所有相關路線。`routeStations(points, route)` 按原線站序取回車站，跳過不存在的 id。不要把同名站當成共站；只有 `buildMapData` 已合併的地理 point 才會共用。

`map-picker.js` 在頁尾渲染 `#line-panel`，只在已設定 `origin`、不是 `selectingOrigin`、資料已載入且起點至少有一條路線時顯示。路線按站數由長至短排序；若已有 `picked` 落車站，預設選包含它的路線，否則選最長路線。`#line-chooser` 只在一條以上路線時顯示；切換路線會清除舊落車站並重繪。沿線按鈕按原線站序排列，起站按鈕 disabled 並標示「上車」；點其他站只選落車站，不會自動提交，仍要按「下一步：設定提醒」。`selectingOrigin` 或 `fixedOrigin` 起站待確認時不可顯示面板；已確認的 `fixedOrigin` 會自動列出沿線。`syncLinePanelSelection()` 同步 `.picked`、`aria-selected`，`selectPoint()` 仍保留原本地圖點選行為。

本輪修改 `lib/map-data.test.ts`、`public/route-map/index.html`、`map-data.js`、`map-picker.js`、`map-picker.css`。196 項 Vitest（20 檔）、`npx tsc --noEmit`、`JTR_EXPORT=1 npm run build` 通過；最終 `out/` 為 76 檔（新增 Next 輸出的 `/index.txt`，不是硬編碼的完整性標準）。臨時 `_manifest.json` 不可部署。

GitHub main 的功能提交為 `0b8d50c51c804534e90b2ab9e556bf86be4ec019`。Workers `japan-train-reminder-assets` 已部署 version 2 `92ddd32a-f8e6-4186-8898-362875ad6a8a`（deployment `8617ec23-56b2-4c4a-9c50-b24b96959efb`，100%），上一個 version 1 `1dd3fc2a-4841-4728-b272-29d993fc07b2` 保留。Pages canonical 仍為 `513147b1-a030-442e-9fa7-aa009fcbe5e4`，因為 `_worker.js` 代理內容未改；完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

正式 Workers 76/76 資產通過 HTTP、大小及 MD5 核對；Pages `/`、`/route-map/`、map-picker JS／CSS、map-data JS 均 200，HTML／JS／CSS 標記存在。正式站驗收：直接以 `fixedOrigin=横浜` 開啟會列出 5 條路線，預設京急本線 47 站，起站標示「横浜 上車」；點戸部後橙色選中、下一步啟用。主頁 iframe 流程為搜尋横浜→設為起站→切東横線 13 站→點反町→下一步，主頁顯示「上車站：横浜／落車站：反町」「東急電鉄 · 東横線」，原有「核對停站」流程保留。香港頁面及兩個車票檔案輸入仍在，console 無錯誤。以上是 Chromium 模擬驗收，不是實際乘車保證。

回滾沿線面板要回滾 Workers 資產，而不是只回滾 Pages：把 `japan-train-reminder-assets` 的 deployment 指向 version 1 `1dd3fc2a-4841-4728-b272-29d993fc07b2` 100%，再逐檔核對舊版 75 個資產。Pages rollback 只會換代理版本，仍會代理到目前的 Workers version；若代理本身有問題，才使用 `6970cb55` 或重新部署完整 Direct Upload。不要把 Pages rollback 當成已還原靜態資產。

## 2026-12-03 還原 Leaflet 地理地圖

使用者明確拒絕示意圖（站點圓點重疊、放到最大仍難以揀站），要求還原本來的地理地圖；Jorudan 只作視覺參考，不再繼續示意圖方案。本輪把 `public/route-map/` 的 `index.html`、`map-picker.js`、`map-picker.css`、`map-data.js` 還原至 `38cec4bef3f6ec14282e592ce5622d4a239442ec` 的 Leaflet／OSM 版本，保留站名搜尋、直接點站、起站／落車站選擇及主頁 iframe 流程。刪除 `public/route-map/schematic-map.js`、`lib/schematic-map.test.ts` 及 `lib/map-data.test.ts` 內只測試已移除 `routes`／`routeStations` 的四個案例；轉車仍未實作，不要說成已完成。

還原提交為 `cfc611d0f97d1e55fcd171bb6abd6559cfa3c306`。`npm test` 為 188 項（19 檔）全數通過，`JTR_EXPORT=1 npm run build` 成功，最終 `out/` 75 檔；`route-map/index.html`、`map-picker.js`、`map-picker.css`、`map-data.js` 的本機 MD5 與正式站完全相同。已部署的建置（排除臨時 `_manifest.json`）75/75 資產通過 HTTP 200、大小及 MD5 核對。車票辨識依賴沒有改動，正式站 OCR 回歸以「鳥羽→松阪」車票相片實測，成功讀出上車站鳥羽及目的站松阪，沒有 JS 例外。

Workers `japan-train-reminder-assets` 已部署 version 3 `e5ecebeb-e4f1-4e27-8578-8406899206cd`（deployment `da575758-55f9-4fac-aff9-3ca032cf84a4`，100%）。version 3 以完成資產 JWT 建立；API 回應的 `script_runtime.assets` 只顯示 `serve_directly: true`、`base_path: "/"`，沒有另行回顯 `html_handling`／`not_found_handling`，但 `/route-map/` 及尾斜線路由正常，實際使用預設 `auto-trailing-slash`。上一個示意圖 version 1 `1dd3fc2a-4841-4728-b272-29d993fc07b2` 及沿線面板 version 2 `92ddd32a-f8e6-4186-8898-362875ad6a8a` 均保留作回滾。Pages canonical 仍為 `513147b1-a030-442e-9fa7-aa009fcbe5e4`，`_worker.js` 代理未改；完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

正式站驗收：手機 375×667 直接開 `/route-map/` 有 24 個站點、6 張 OSM 圖磚及 Leaflet 容器，無 `#line-panel`；搜尋新宿可選中並啟用「選為落車站」。主頁 390×844 iframe 有 32 個站點、9 張圖磚；搜尋横浜→設為起站、反町→設為落車站後，主頁顯示「上車站：横浜／落車站：反町」「東急電鉄 · 東横線」及「下一步：核對這班車的停站」。桌面 900×768 有 65 個站點、15 張圖磚。以上為 Chromium 模擬驗收，不是實際乘車或定位保證。

回滾原版地圖：把 Workers deployment 指回 version 1 `1dd3fc2a-4841-4728-b272-29d993fc07b2` 100%，再逐檔核對 75 個舊資產；Pages rollback 只換代理，不會換 Workers 資產。

## 2026-12-04 起點後沿線選站（加回）及主頁入口

使用者指出「選擇車站」應是：先揀上車站（起點必在某條路線），輸入欄便彈出該線的有限車站清單，直接揀落車站，不必在全國地圖找。舊版沿線面板在 2026-12-03 還原 Leaflet 地圖時被移除，本輪加回，並在主頁新增直接入口。轉車功能仍未實作，不能說成已完成轉車規劃。

`public/route-map/map-data.js` 的 `buildMapData` 再次輸出 `routes`、`routesByPoint`；`routeStations(points, route)` 按原始 `line.stations` 站序取回車站，重複經過的合併站只保留一次。`map-picker.js` 的 `#line-panel` 只在已設定 `origin` 且該站至少有一條路線時顯示；路線按站數長至短排，若已選落車站則優先選包含它的路線，否則選最長路線。`#line-chooser` 只在多於一條線時顯示；切線會清除已選落車站並重繪。沿線結果按站序列出，按鈕文字標明「沿線車站 · 按此選為落車站」；選中後清單會收起，讓底部確認掣可見，搜尋框再聚焦時重開。沒有起點時仍保留原本全國站名搜尋。

主頁新增 `[data-line-picker-open]`「沿線揀站」，以 `openMap("origin")` 開啟 iframe；地圖初始提示「先揀上車站並按『設為起站』；之後會列出該線車站揀落車站」，確認掣文字為「確認起站及落車站」。`selectionPurpose=origin` 時未設起站，確認掣保持 disabled，避免只選落車站就返回。原有 `[data-map-open]` 改名「地圖自由揀站」，保留直接點地圖的全國搜尋及原本流程；主頁說明為「沿線揀站：先揀上車站，再從該線車站清單揀落車站」。

沿線面板與搜尋結果分組為「沿線：公司 · 路線（N 站）」及「其他路線車站（可能要轉乘）」。這只是名稱搜尋分類，不代表已驗證直達、停站或轉乘；不要把其他路線結果當成可行車程。`lib/map-data.test.ts` 補回 4 個站序／共站測試。

驗收：`npm test` 192 項（19 檔）、`npx tsc --noEmit`、`JTR_EXPORT=1 npm run build` 全部通過，`out/` 75 檔。正式站 v5 全量 75/75 資產 HTTP／大小／MD5 通過；v6 四個改動資產（`index.html`、`404.html`、`index.txt`、`route-map/map-picker.js`）MD5 全部通過，全部 75 個資產 HEAD 200 且 Content-Length 相符；其餘資產 hash 未改，沿用 v5 全量結果。手機 375×667：主頁按「沿線揀站」→搜尋反町→設為起站→東横線 13 站清單→選横浜→確認，主頁顯示「上車站：反町／落車站：横浜」「東急電鉄 · 東横線」；未設起站時確認掣 disabled，設站後未選落車站仍 disabled，選站後才啟用。獨立 `/route-map/` 以横浜為起點顯示 5 條線，預設京急本線 47 站，切東横線後可選反町；桌面 900×768 正常；無起點搜尋新宿仍有 3 個結果。車票 OCR 以「鳥羽→松阪」相片回歸成功，車票面板原有的「選擇下車站」有限選項保留；鳥羽 fixedOrigin 地圖會顯示該站路線清單，但松阪不在鳥羽線同一條原始路線，仍需使用其他路線或轉乘，這是未實作轉車的限制。唯一 console 404 為 `/favicon.ico`，不是應用資產。

部署：Workers `japan-train-reminder-assets` 依序建立 version 4 `6c752366-3a63-4c69-aef1-dfd97675f75c`（deployment `5a351f57-5b53-47f0-8c1f-28e05928e9d9`）、version 5 `05c40218-f08d-4e61-ad31-b933479e5191`（deployment `3e1486b6-cb78-46db-af4f-433ef8958f16`）、最終 version 6 `797dd597-72c9-49d8-8c45-f7b9a8a7b879`（deployment `8e7b7d82-5a93-46ba-8bfc-866f9bb4ff32`，100%）。version 6 加入起點模式確認掣 guard。回滾點 version 3 `e5ecebeb-e4f1-4e27-8578-8406899206cd`（原版 Leaflet，deployment `da575758-55f9-4fac-aff9-3ca032cf84a4`）仍保留；Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。回滾沿線面板應把 Workers deployment 指回 version 3 100%，Pages rollback 只換代理，不會換 Workers 資產。

以上是 Chromium 手機／桌面視口、模擬點擊及本地資產核對，不是實際乘車、背景定位或全日本轉乘保證。

GitHub main 的應用程式提交為 `a9b7f9a`（`Add along-line destination picker and main entry`），已推送至 `origin/main`；本文件其後只補驗收描述，不需要重新部署。

## 2026-12-04 放大上車站／落車站名稱

使用者指出「上車站」及「落車站」是行程面板最重要的兩個資料，必須一眼看到，不可與普通文字同大小。本輪只在 `components/TicketJourneyPanel.tsx` 及 `app/globals.css` 處理顯示層，不改 OCR、落車站候選、沿線選站或地圖資料。

`TicketJourneyPanel` 新增 `[data-journey-stations]` 區塊：左邊小標籤「上車站」加 `strong.journey-station-name`，中間箭嘴，右邊「落車站」加同名樣式；缺少上車站顯示「未讀到」，缺少落車站顯示「未選」，兩者加 `.missing`。原本 `h2.journey-route` 的細字「上車站：…／落車站：…」已移除，避免重複。下車站下拉的選項文字由「目前輸入：松阪」改為純「松阪」；當輸入站不在該線候選清單時，下方提示「目前輸入的『松阪』不在這條線的候選清單；你仍可保留，或改選其他站。」。`aria-label="行程車站"` 已移除，讓兩個站名成為可讀文字。

CSS：`.journey-stations` 為三欄 grid、淺綠底框；`.journey-station-label` 0.78rem 灰字；`.journey-station-name` 為 `clamp(1.55rem, 7.5vw, 2rem)`、900 字重、深藍、`overflow-wrap:anywhere`；`.missing` 為 1.2rem 灰字。下車站 `select` 為 `min-height:3.6rem`、1.5rem、800 字重。深色按鈕白字及陰影規則未改。

驗收：`npm test` 192 項（19 檔）全過、`npx tsc --noEmit` 無錯、`JTR_EXPORT=1 npm run build` 成功，`out/` 75 檔。本地及正式站 375×667 均量得兩個站名 28.125px／900 字重、下車站 select 24px／800 字重、無橫向溢出、無 JS 例外；車票 OCR「鳥羽→松阪」及沿線選站「反町→横浜」兩條流程都顯示新大字區塊。截圖為 `jtr-big-stations-prod.png` 及 `jtr-big-stations-route-prod.png`。以上是 Chromium 模擬驗收，不是實際乘車保證。

部署：Workers `japan-train-reminder-assets` 建立 version 7 `9f3fb8d8-96b8-4999-b4d2-03d9d4e864d0`（deployment `4f6601fa-e9d6-4645-880d-9558e7b2f383`，100%）。本次只上載 5 個改動資產（`/index.html`、`/index.txt`、`/404.html`、`_next/static/css/06e7a2fd2893d132.css`、`_next/static/chunks/app/page-9a1e1e507d4b9140.js`），其餘 70 個沿用 version 6；正式站全部 75 個資產 GET 200，5 個改動資產 MD5 與本機完全相同。回滾點 version 6 `797dd597-72c9-49d8-8c45-f7b9a8a7b879`（deployment `8e7b7d82-5a93-46ba-8bfc-866f9bb4ff32`）及 version 3 `e5ecebeb-e4f1-4e27-8578-8406899206cd`（原版 Leaflet）保留；Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。回滾本輪只需把 Workers deployment 指回 version 6 100%，Pages 不需重新部署。

## 2026-12-04 香港行程圓點時間軸及全部分段

使用者提供三張截圖：香港手動點站目前是普通橫線車站列；希望改成中間參考圖的圓點＋連接線時間軸；同時指出行程頁只顯示「第 1/3 段」，其他 2/3、3/3 看不到，應該可以逐段查看以核對路線。本輪只改香港行程顯示，不改 `planHkRoute` 的選路邏輯、港鐵站序、提醒觸發或日本功能。

`components/HkTripApp.tsx` 新增 `viewLeg` 狀態。行程開始時設為目前段；每次轉段時同步設為新一段；重設時歸零。行程頁上方以 `.hk-leg-switcher` 顯示全部分段按鈕（例如 `1/3`、`2/3`、`3/3`），每個按鈕顯示段數、路線名及「現在」或「往目的地」。按下非目前段只會進入唯讀預覽，顯示該段完整車站、上車站及轉車／目的地，不會改動 `legIndex`、`stationIndex` 或提醒狀態；預覽橫幅提供「返回目前路段」。目前段仍保留原本的「到達」按鈕、現在站、剩餘站數、前 2 站及轉車提示。

車站列改為 `.hk-trip-stops` 圓點時間軸：每行三欄（軌道、站名、狀態／按鈕），`.hk-stop-track::before` 畫 4px 垂直連接線，首尾行只畫到圓點中心；`.hk-stop-dot` 直徑 24px。現在站為實心綠色加淺綠光環，已過站為實心灰，未到站為白底灰邊；預覽段的上車及終點為實心深藍。狀態文字及「到達」按鈕保留在右側，窄屏不橫向溢出。分段按鈕在 320px 闊時每粒約 93.9px，仍可讀。

驗收：`npm test` 192 項（19 檔）、`npx tsc --noEmit`、`JTR_EXPORT=1 npm run build` 全過，`out/` 75 檔。本地及正式站以港島綫北角→屯馬綫屯門（3 段：港島綫→東鐵綫（羅湖）→屯馬綫）實測：三個分段按鈕全部出現；1/3 目前段有 6 個圓點及 1 個「到達」；按 2/3 顯示金鐘→會展→紅磡預覽、0 個「到達」；按 3/3 顯示 12 站；返回目前段後「到達」恢復；行到金鐘轉段後自動切到 2/3，按鈕及時間軸同步。320、375、393 闊均無橫向溢出、無 JS 例外。日本車票相片「鳥羽→松阪」回歸仍讀出上車站鳥羽／落車站松阪，站名 28.125px／900 字重、下車站 select 24px，沒有受影響。

部署：Workers `japan-train-reminder-assets` 建立 version 8 `dfc36631-022d-4275-8c9c-4bbc2ed3c7e2`（deployment `b8f6a607-e7b2-4e6f-8abe-bbb5437ecce7`，100%）。本次只上載 5 個改動資產（`/index.html`、`/index.txt`、`/404.html`、`_next/static/css/5f3cbabf2408dd8d.css`、`_next/static/chunks/app/page-588045db2add19be.js`），其餘 70 個沿用 version 7；正式站 75 個資產全部 GET 200，5 個改動資產 MD5 與本機完全相同。回滾點 version 7 `9f3fb8d8-96b8-4999-b4d2-03d9d4e864d0`（deployment `4f6601fa-e9d6-4645-880d-9558e7b2f383`，大字站名）及 version 6 `797dd597-72c9-49d8-8c45-f7b9a8a7b879`（沿線選站）保留；Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。回滾本輪只需把 Workers deployment 指回 version 7 100%，Pages 不需重新部署。以上是 Chromium 模擬驗收，不是實際乘車或轉乘可行性保證。

## 2026-12-04 香港版接入參考自動靜默追蹤

使用者指出香港版原本只係手動點站，與原意不同；提供 <https://cw91020251212.github.io/mtr-alighting-reminder-hk/> 作參考，並明確回覆「可直接抄襲，是我做的」。本輪因此不再在舊手動頁上加減，而是把使用者提供的參考版完整接入為正式香港版；舊手動元件仍保留在程式內作歷史及備份，但主頁香港入口改為 `/hk/`。

新增 `public/hk/` 六個檔案：`index.html`（參考版單頁應用，含 GPS、提示點、拓撲圖、語音、震動、通知、螢幕保護、設定）、`mtr-network.js`（99 站座標、路線及官方站點 ID）、`sw.js`、`manifest.json`、`icon-192.png`、`icon-512.png`。`index.html` 加入「← 返回主站（日本／香港）」頁尾連結；`app/page.tsx` 的香港按鈕改為 `window.location.assign("/hk/")`，地方說明改為「港鐵。自動靜默追蹤，手動點站後備。」。

接入時修正參考版三個實際問題，沒有改動其選路或提示邏輯：
1. 起點確認後 `history` 為空，進度時間軸只顯示「目前 GPS 位置」而沒有起點。`processLocation` 改為在首次確認時也呼叫 `fillSkipped`，起點即顯示 GPS 確認。
2. 行程卡未開始時被 `is-collapsed` 收起，按「全網揀站圖」也看不到地圖。`setVisualView` 及 `renderStatus` 改為選圖時展開；現時未開始也可用全網圖揀站。
3. 隱藏地圖的 `getBoundingClientRect()` 為 0，`focusRoute` 計出 `NaN` viewBox。aspect 改為寬高非 0 才用實際比例，否則用 1.4，console 不再出 SVG viewBox NaN。

驗收：`npm test` 192 項（19 檔）全過、`npx tsc --noEmit` 無錯、`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。本地及正式站以 Playwright geolocation mock 實測：主頁香港入口到 `/hk/`；太和確認後進度顯示 `TWO:gps`；由太和跳到荃灣顯示 2 GPS 確認、16 推算及終點提示；由太和經大窩口到荃灣則觸發 `pre-TSW` 及 `destination-TSW`；390px 及 320px 均無橫向溢出；全網圖 98 個站點、viewBox 正常；頁尾返回主站成功。正式站 81/81 資產 GET 200，大小及 MD5 與本機 manifest 完全相同；日本車票相片「鳥羽→松阪」OCR 回歸仍讀出上車站鳥羽、落車站松阪，無 JS 例外。MTR 官方預計時間 API 在瀏覽器有 CORS 限制，頁面顯示「暫未能取得」，不影響 GPS 及提示；背景／鎖屏定位仍受瀏覽器限制，不能保證。

部署：Workers `japan-train-reminder-assets` 建立 version 9 `26112087-dc18-4dc4-8537-063ff864cfa0`（deployment `6bd47345-3f34-4c0c-8f8c-951baae22afa`，100%）。本次上載 10 個新／改動資產（3 個 bucket：`/hk/manifest.json`、`/index.html`、`/hk/icon-192.png`、`/hk/icon-512.png`；`/hk/sw.js`、`/404.html`、`/hk/index.html`；`/index.txt`、`/hk/mtr-network.js`、`_next/static/chunks/app/page-5e99bc78cd598045.js`），其餘 71 個沿用 version 8。回滾點 version 8 `dfc36631-022d-4275-8c9c-4bbc2ed3c7e2`（deployment `b8f6a607-e7b2-4e6f-8abe-bbb5437ecce7`，香港圓點時間軸）及 version 7 `9f3fb8d8-96b8-4999-b4d2-03d9d4e864d0`（大字站名）保留；Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。回滾本輪只需把 Workers deployment 指回 version 8 100%，Pages 不需重新部署。以上是 Chromium 模擬驗收，不是實際乘車、背景定位或轉乘可行性保證。

## 2026-12-04 日本版移除必 tick 及同名站自動接駁（version 11）

使用者指出日本版揀好目的地後，仍要 tick 停站確認、平行線確認等多項選項才可啟用提醒，否則「冇反應」；要求既然一定要用就預設好，不應逼人 tick。本輪先移除所有必 tick 閘；驗收車票相片時再發現「鳥羽→松阪」因 3 個同名松阪而仍要人手揀，於是同日加做同公司跨路段自動接駁，讓正確的近鐵松阪自動選中，不再列出不可能的 JR 松阪。

`components/TicketJourneyPanel.tsx`：
- 非官方停站資料的「我現在坐的是各站停車…」改為預設勾選；文案「預設：這班是各站停車…（如坐特急，提醒可能偏早）」。快速／特急停站明細仍可展開修改，但不再要求「我已核對…」才可開始。
- 起／到站有多條共同路線時自動預設第一條，顯示「已預設第一條，如不對才選另一條」，不再要求先選。
- GPS 平行線警告改為純提示「附近有平行線…不需再另作確認」，移除 `warningAccepted` checkbox。
- `startMode === "blocked"` 時主按鈕直接變成「這段不支援 GPS，改用手動報站」，按一下即以手動開始。
- `allStops` 預設 true；移除 `customConfirmed` 狀態及相關閘。
- 已有自動行程時隱藏同名落車站選單；停站依據文案改為「預設各站停車（可展開修改）」。
- `TripApp.tsx` 移除 `ack`、`transferAck` 及所有 `setAck`／`setTransferAck`；`canRun` 改為 `(starting === "auto" || starting === "warn") && !journeyTicket`；`canManualStart = manualOk`；平行線及未驗證轉乘改為純提示。車票目的地等於主頁輸入時，隱藏主頁重複的同名站候選。

`lib/journey.ts` 新增同公司路徑鏈：只在沒有同一 path 直達選項時，經共用總站把同一公司的連續路段接成一條行程（最多 3 段），合併 stations、chainage、radius、gapSeconds 及 vertices；`JourneyOption.pathIds` 記錄所用路段，`buildTicketJourney` 按整條鏈核對原站等級。第一個實際案例為近鐵鳥羽線（p171）＋山田線（p150）：鳥羽→池の浦→朝熊→五十鈴川→宇治山田→伊勢市→宮町→小俣→明野→明星→斎宮→漕代→櫛田→東松阪→松阪，共 15 站，提醒點櫛田（距松阪 2 站），`startMode` 為 warn，可直接開始。`lib/journey.test.ts` 新增此回歸測試。

驗收：`npm test` 193 項（19 檔）全過、`npx tsc --noEmit` 無錯、`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。正式站 Playwright（390×844、zh-HK、GPS mock）：
- 「目黒＋山手線」warn 畫面 0 個 checkbox；按「用畫面定位」即開始，顯示「定位提醒中」、現在品川、下一站大崎、目的地目黒、剩餘 3 站。
- 「新宿」轉乘面板 0 個 checkbox；可直接開始。
- 車票相片「鳥羽→松阪」：上車站鳥羽、落車站松阪、近鐵鳥羽線、15 站、櫛田提醒；畫面只有已預設的各站停車 checkbox，沒有 3 個同名松阪候選；主按鈕「我已上車，開始這趟提醒」為 primary、非 disabled；按下後顯示「定位提醒中」、剩餘 14 站，0 個 checkbox，無 JS 例外。
- 香港 `/hk/` 標題「港鐵終點提醒」、開始按鈕及返回主站連結正常；香港檔案本輪未改，version 9 的靜默追蹤驗收仍適用。
- 正式站 81/81 資產 GET 200，大小及 MD5 與本機完全相同。

部署：Workers `japan-train-reminder-assets` 先建立 version 10 `08387ea1-f646-47cf-a76e-36fd7404f93b`（deployment `c1c1f1e2-5a37-4c55-9f86-a0bed71afdfa`，100%，只移除必 tick，未含同名站接駁），再建立最終 version 11 `a8e94cc3-df60-44bd-9686-4d14bdf28723`（deployment `f9692472-d38b-4e29-9df8-02ea9dc7dd39`，100%）。version 11 只有 4 個改動資產：`/404.html`、`/index.html`、`/index.txt`、`_next/static/chunks/app/page-34851280cc400a84.js`，其餘 77 個沿用 version 10。回滾點 version 10 `08387ea1-f646-47cf-a76e-36fd7404f93b`（deployment `c1c1f1e2-5a37-4c55-9f86-a0bed71afdfa`，無 tick 但未接駁）及 version 9 `26112087-dc18-4dc4-8537-063ff864cfa0`（deployment `6bd47345-3f34-4c0c-8f8c-951baae22afa`，香港自動版）保留；Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。回滾本輪只需把 Workers deployment 指回 version 10 或 version 9 100%，Pages 不需重新部署。以上是 Chromium 模擬驗收，不是實際乘車、GPS 準確度或轉乘可行性保證。

## 2026-12-04 日本一般行程 GPS 失敗後可選手動報站（version 12）

version 11 驗收後再測「沒有定位權限」情境，發現一般（非車票）行程雖然顯示「定位被拒絕或失敗。已保留這趟行程，可改用手動報站」，但畫面沒有手動入口；車票行程有「繼續已設定行程：手動報站」，一般行程則只剩示範播放。這不是必 tick 閘，但會令不想開定位或定位失敗的人在最後一步卡住。

`lib/manual.ts` 的 `manualStations` 增加第三個參數 `allowAnyReason = false`；預設行為不變，只有明確傳 `true` 時，才為非地鐵／隧道的一般路線建立手動站清單。`components/TripApp.tsx` 的 `manualRows` 對一般目標改用 `manualStations(CATALOG, target, true)`；`manualOk` 不再要求 `isManualReason`；新增 `manualOffer`，只在單段（`!transferOn`）、非車票、`startMode` 為 auto 或 warn 時，於「已選」卡下顯示「不用定位，手動報站」。按下後直接進入「手動報站中」，列出本段車站供點選，不經任何確認框。轉乘行程不顯示此按鈕，避免只提醒到轉車站而沒有第二段。

驗收：`npm test -- --run` 194 項（19 檔）全過、`npx tsc --noEmit` 無錯、`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。正式站 Playwright（390×844、zh-HK）：
- 「目黒＋山手線」GPS mock 於品川：畫面 0 個 checkbox，按「用畫面定位」後顯示「定位提醒中」、現在品川、下一站大崎、目的地目黒、剩餘 3 站。
- 「新宿＋山手線」按「不用定位，手動報站」：按鈕可見且可即按，進入「手動報站中」，列出 9 個本段車站（田端至新宿），可點選，0 個 checkbox。
- 車票相片「鳥羽→松阪」：15 站、櫛田提醒、上車站鳥羽／落車站松阪大字；「我已上車，開始這趟提醒」即時可用，按下後「定位提醒中」、剩餘 14 站、車票面板收起後 0 個 checkbox。唯一可見的「各站停車」選框已預設勾選，不是必經步驟；15 個快速／特急停站選框收在「快速／特急：核對並選擇這班車的停站」摺疊區內，只作改動。
- 香港 `/hk/`：標題「港鐵終點提醒」、返回主站連結正常；只有已知 MTR 班次 API CORS 錯誤，沒有其他 JS 例外。香港檔案本輪未改。
- 正式站 `/` 與 `/hk/` 回應 200，MD5 分別為 `cea9a7359b002c38ddf143d3e6d9b9cd` 及 `e89a692518f9f24d5ed280460e656ec9`；`/index.txt` 及新 page chunk 的 MD5 與本機相同。

部署：Workers `japan-train-reminder-assets` 建立 version 12 `f239b204-58d0-4dba-99c2-e6e8331a7daf`（deployment `ae805f0c-29e0-498c-b9dc-7faa35e3d075`，100%）。本次上載 4 個資產（3 個 bucket：`/index.txt`、`_next/static/chunks/app/page-fe09ea69a3e466c3.js`；`/index.html`；`/404.html`），其餘 77 個沿用 version 11。回滾點 version 11 `a8e94cc3-df60-44bd-9686-4d14bdf28723`（deployment `f9692472-d38b-4e29-9df8-02ea9dc7dd39`，無 tick＋同名站接駁）及 version 10 `08387ea1-f646-47cf-a76e-36fd7404f93b`（deployment `c1c1f1e2-5a37-4c55-9f86-a0bed71afdfa`）保留；Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。回滾本輪只需把 Workers deployment 指回 version 11 100%，Pages 不需重新部署。以上是 Chromium 模擬驗收，不是實際乘車、GPS 準確度或轉乘可行性保證。

## 2026-12-04 附近唯一車站定位寬限（version 13）

使用者指出 120 米精度門檻太執著：車站附近如果只有一個目標，即使 GPS／網絡定位誤差較大（地底、大廈遮擋），都應該照用嗰個站，不應白白浪費可用定位。這個判斷合理，但只適用於「附近確實只有一個站」；有兩個或以上就不能猜。

`lib/matcher.ts` 新增 `uniqueStationNear`：
- 只在精度大於 120 米、或位置離路線超過 80 米時啟用。
- 精度上限 300 米；搜尋半徑為 `min(300, max(150, accuracy))`。
- 所選路線 300 米內必須**恰有一個**車站；兩個或以上回傳 `null`，不猜。
- 位置投影到路線的橫向距離仍須 ≤200 米，否則當作遠離路線。
- 符合時直接把該站設為 `here`，`cleared` 設為 `here - 1`（起點除外），`lastGood` 用該站 chainage；跳過按投影逐站清除，避免差定位亂標已過站。
- 年齡仍須 ≤15 秒；精度 >300 米一律不用。
- 原本 ≤120 米、橫向 ≤80 米的精確匹配完全不變；≤80 米才做的平行線判斷也不變。

`lib/matcher.test.ts` 新增 3 個回歸測試：250 米精度、150 米外唯一站可接受；兩個站都在 250 米內時不接受；350 米精度或離線 250 米時不接受。合共 197 項測試（19 檔）全過，`npx tsc --noEmit` 無錯，`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。

正式站 Playwright（390×844、zh-HK）：目黒＋山手線，GPS mock 在品川站以東約 150 米、accuracy 250；按「用畫面定位」後仍顯示「定位提醒中」、現在品川、下一站大崎、目的地目黒、剩餘 3 站、0 個 checkbox、無 JS 例外。這證明差定位在「附近唯一站」時不會再卡死；有兩個站或誤差超過 300 米時仍會拒絕，不會亂報。

部署：Workers `japan-train-reminder-assets` 建立 version 13 `205fc418-4fde-4f19-b2dc-0d37983921e4`（deployment `da5467c0-124c-45f6-ad8c-12b8c442072f`，100%）。本次上載 4 個資產（3 個 bucket：`/index.txt`、`_next/static/chunks/app/page-389eb8868c54fe40.js`；`/index.html`；`/404.html`），其餘 77 個沿用 version 12。正式站 `/`、`/index.txt`、新 page chunk 及 `/hk/` 的 MD5 與本機相同。回滾點 version 12 `f239b204-58d0-4dba-99c2-e6e8331a7daf`（deployment `ae805f0c-29e0-498c-b9dc-7faa35e3d075`）及 version 11 `a8e94cc3-df60-44bd-9686-4d14bdf28723`（deployment `f9692472-d38b-4e29-9df8-02ea9dc7dd39`）保留；Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。回滾本輪只需把 Workers deployment 指回 version 12 100%，Pages 不需重新部署。以上是 Chromium 模擬驗收，不是實際乘車、GPS 準確度或所有車站距離的保證。

## 2026-12-04 日本版影站名確認現在站、方向＋GPS、自動轉線（version 14）

使用者提出三項：外國人不懂日本漢字，只會影站名，程式應以 OCR＋GPS 估算他現在在哪一站，不可因 GPS 不準就放棄；香港版行駛途中會用方向＋GPS 估算位置，日本版也應同樣；香港版有轉線功能，日本版也要加返。本輪完成這三項，沒有改動香港檔案。

影站名確認現在站（`lib/station-now.ts`、`components/TripApp.tsx`）：
- `stationCandidates(name)` 把同名目錄資料按 300 米距離傳遞式合併成實體站；同一站的多條線合併為一個候選，避免使用者見到多個同名同站選項。
- 相片只讀到獨立站名（沒有上車站／落車站）時，主頁顯示「我而家喺呢站，用定位確認」。
- 只有一個實體站：即時確認，完全不等待 GPS；GPS 失敗仍可用。
- 多個實體站：先取一次 GPS（高精度、15 秒 timeout、可接受 30 秒內快取）；最近站 ≤2,000 米、第二近站 ≥max(最近＋3,000 米, 最近×3)、精度 ≤max(2,000 米, (遠−近)/2) 才自動確認；否則列出全部同名站，顯示公司、線、約多少米，讓使用者直接揀。
- GPS 被拒或 timeout：照樣列出全部同名站，文案明示「唔會因為冇 GPS 就放棄」。
- 確認後把該站設為地圖起站，直接開路線圖揀落車站；亦可用同一按鈕把讀到的站當作落車站，下面照常填好。

方向＋GPS 中途估算（`lib/matcher.ts`、`lib/matcher.test.ts`）：
- MatcherState 新增 `direction`（forward／reverse／unknown）、`directionRun`、`lastProjectedM`、`reverseLatched`；StepEvent 新增 `inferred`、`reversed`、`recovered`。
- 以連續沿線投影變化判斷方向，閾值 max(25 米, min(150 米, accuracy))，連續 2 次同向才確認，避免單次漂移亂轉向。
- 逆行時仍更新 here／frontier／lastGood，狀態顯示「逆行」，跳過 ask，只提示一次；回復順行時提示「已回復順行」。
- 順行已證實而 frontier 一次跳過 ≤4 個站時，直接補記已過站並提示「按行駛方向推算已過 N 個中間站」，不再停下來問；跳過太多或方向未確定時維持原本的 ask。
- 弱定位唯一站匹配時也填 skipped，令後續推算有完整基礎。
- 行駛工具列及「行程詳情」均顯示方向：順行／逆行／未確定；事件橫幅顯示逆行警告、回復順行、方向推算補站。

日本版轉線（`lib/transfer-options.ts`、`components/TripApp.tsx`、`components/TicketJourneyPanel.tsx`）：
- 主頁轉乘入口改名「轉線（目的站不在這條線上）」。
- 選好現在這條線及目的站後，若目的站不在線上，新增「自動接駁轉線站」面板：列出現在線與目的線有同名站（步行 ≤800 米）的交會站，按一下同時設定轉車站及第二段目的地，不需再手動揀兩次。
- 選好現在線後收起長車站清單，只顯示「現在這條線：公司 · 線」及「改現在這條線」，減少畫面雜亂。
- 自動接好後顯示「已自動接好：在 X 轉 Y，目的地 Z」；到轉車站前照樣提前 2 站提醒，轉車後第二段繼續提醒到目的地。
- 「我已轉車」不再清除第二段；手動改轉車站或改現在線時才清除，避免舊接駁殘留。
- 車票／地圖行程若因目錄缺少該線路段而顯示「這段路線資料不足」，新增「改用轉線設定」按鈕，一按保留已選目的地、清除車票並開啟轉線面板，不會把使用者困死。

驗收：
- `npm test -- --run` 21 檔 207 項全過；`npx tsc --noEmit` 無錯；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 本地 Playwright（430×932、zh-HK）重跑：
  - 新宿站名相片：唯一實體站即時確認，地圖顯示「已保留起站『新宿』」，可選山手線及池袋，行程 新宿→池袋、高田馬場提醒、5 站、GPS 可用。
  - 市役所前站名相片＋GPS 在伊予鉄道：自動確認最近實體站；拒絕定位後列出 8 個同名站，文案「唔會因為冇 GPS 就放棄」。
  - 方向：五反田→大崎→剛過大崎顯示順行、下一站五反田、剩 1 站；回頭顯示逆行、下一站大崎、剩 2 站及逆行警告；再前進回復順行，進入五反田行程結束。全程無 JS 例外。
  - 轉線：田園調布（目黒線）→轉線（目的站不在這條線上）→五反田（山手線）→自動接駁「目黒 轉 目黒線」→顯示已自動接好→我已轉車→第二段 GPS 可用；播放示範第一段「進入大崎。轉車目黒還有 2 站：五反田、目黒。」第二段「進入大岡山。目的地田園調布還有 2 站：奥沢、田園調布。」。
  - 車票相片「鳥羽→松阪」回歸：上車站鳥羽、落車站松阪、櫛田提醒、15 站、GPS 可用、0 個同名站候選，version 13 車票流程未受影響。
- 截圖：`v14-jp-station-offer.png`、`v14-jp-station-map.png`、`v14-jp-station-nearest.png`、`v14-jp-station-gps-failed.png`、`v14-jp-direction-forward.png`、`v14-jp-direction-reverse.png`、`v14-jp-direction-arrived.png`、`v14-jp-auto-transfer-options.png`、`v14-jp-auto-transfer-ready.png`、`v14-jp-transfer-second-leg.png`、`v14-jp-transfer-entry.png`、`v14-jp-ticket-regression.png`。

部署：Workers `japan-train-reminder-assets` 建立 version 14 `4895ec40-9cb4-4c59-b5e3-0ee33ccf4c99`（deployment `7805f0ff-5037-4eb3-8444-f9f2c648bcef`，100%）。本次只上載 4 個改動資產（3 個 bucket：`/index.txt` MD5 `e775b7cb0fbfb2f48678a0323f43edbb`、`_next/static/chunks/app/page-3856d7e92251e4ff.js` MD5 `c3a8ab83a11e037b4e98aeb74c1e6402`；`/index.html` MD5 `71afbaab6985bcc1b420f20640665647`；`/404.html` MD5 `23908a9a559ec2c7788ccf28dfcdecfd`），其餘 77 個沿用 version 13。正式站以瀏覽器 UA 加 `-L` 核對：`/`、`/index.txt`、`/404.html`、新 page chunk 及 `/hk/` 全部 HTTP 200，前四者 MD5 與本機完全相同；`/hk/` MD5 保持 `e89a692518f9f24d5ed280460e656ec9`，香港檔案未改。正式站 Playwright 重跑新宿站名確認（地圖保留起站、山手線 9 站）、市役所前多站（GPS 最近確認、拒定位列出 8 站）、方向（順行／逆行／回復、進入五反田結束）、自動轉線兩段示範，全部通過，無非 MTR／CORS 的 JS 例外。正式站車票相片「鳥羽→松阪」亦讀出上車站鳥羽、落車站松阪、櫛田提醒、15 站及 GPS 可用，沒有同名站候選。回滾點 version 13 `205fc418-4fde-4f19-b2dc-0d37983921e4`（deployment `da5467c0-124c-45f6-ad8c-12b8c442072f`）保留；Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。回滾本輪只需把 Workers deployment 指回 version 13 100%，Pages 不需重新部署。以上是 Chromium 模擬驗收，不是實際乘車、GPS 準確度或所有轉乘組合的保證；轉線只覆蓋目錄中有同名交會站的路線，不是完整轉乘規劃系統。

## 2026-12-04 日本版跨線轉乘：補齊地下鐵路段及地圖落車線（version 15–16）

使用者回報：同一組不同線的起訖站，在「換乘案內」可以用轉線方法到達，但本程式做不到；而且試了多個組合都不成功，不是單一問題。要求助手自行重現，不要只等使用者舉例。

根因（不是單一按鈕問題）：
- `data/n02-catalog.json` 10,150 筆站線中，原本有 1,263 筆沒有 `pathId`；沒有路段就不能判斷兩條線有沒有交會站，也不能計站序及提醒點。
- `data/n02-paths.json` 原本只有 767 條路段，完全沒有東京地下鉄、都營、大阪 Metro（南港線以外）、名古屋市、札幌市、横浜市、福岡市、京都市、神戸市、仙台市地下鐵的路段；JR 山手線也只有零碎資料。轉線引擎只認完全同名、步行 ≤800 米、最多兩次轉乘，所以很多實際上可轉的組合被判定「沒有交會站」。
- 地圖「沿線揀站」在選好起站後，目的地只會沿用起站那條線；跨線目的地雖然搜尋得到，但沒有落車線可選，會用目錄第一條線，於是接駁到錯的線。

資料修正（`data/n02-paths.json`、`data/n02-catalog.json`、`public/data/lines.json`、`public/data/stations.json`）：
- 由「鉄道駅LOD」（https://uedayou.net/jrslod/，國土數值情報 N02）匯入 45 條新路段（`x9000`–`x9044`）：42 條地下鐵（仙台、名古屋、大阪、札幌、東京地下鉄、都營、横浜、神戸、福岡、京都）＋JR 山手線完整 30 站＋京都市烏丸線、東西線。新路段有 `source:"鉄道駅LOD"`、`sourceLine`，站名與目錄同名線完全吻合。
- 路段總數 812 條；目錄 738 筆補上 `pathId`，仍有 538 筆沒有路段（主要是 JR 各線未完整覆蓋）。目錄 49 筆由舊路段更新到新路段（山手線 25 筆＋京都 24 筆）。
- 銀座線 `x9022` 已反轉為浅草→渋谷，與目錄站序一致。

轉線邏輯（`lib/transfer-options.ts`、`lib/transfer-options.test.ts`）：
- `TRANSFER_GROUP` 轉乘別名：大阪／梅田／大阪梅田／東梅田／西梅田；難波／大阪難波／なんば；新宿／新宿西口；名古屋／名鉄名古屋；三宮／神戸三宮／三ノ宮。別名站仍要求實際步行 ≤800 米。
- `distanceM` 改為實際步行距離；`alertable` 改為 `(station.lineIndex ?? 0) >= 2`，只決定能否提前 2 站提醒，不阻止選站。
- 新增測試：大阪站↔梅田、京都烏丸線→東西線、新宿山手線→東京丸ノ内線等，連同原有測試共 8 項。

地圖選站（`public/route-map/map-picker.js`、`public/route-map/index.html`、`public/route-map/map-picker.css`、`components/TripApp.tsx`、`lib/map-selection.ts`）：
- 選起站前（`purpose=origin`）揀站即顯示該站路線 `#line-chooser`；切線時若已選站仍在線上就保留，不再把確認起站掣變成 disabled；`pick-origin` 記錄 `originRoute`。
- 起站確認後，目的地若屬於多條線，新增 `#destination-line-chooser`「落車線」選單；可選名古屋本線、丸ノ内線等，`pick-destination` 回傳 `{...point, company, line}`。`lib/map-selection.ts` 會驗證該路線確實屬於該站。
- 搜尋結果顯示該站所有路線名；`TripApp` 新增 `mapOriginIds`，車票／地圖行程只按起站所選路線篩選；`discardTicket` 改用 `mapDestination.company/line` 找回正確落車線，不再用目錄第一條。
- 無交會站時顯示 `[data-auto-transfer="none"]`：「這條線與「X」沒有交會站。請先在上面選你乘坐的落車線…」；自動接駁按鈕顯示步行距離及「到轉車站前 2 站會提醒」或「轉車站太近線頭，沒有提前 2 站提醒」。

驗收（本機 `npm test -- --run` 21 檔 213 項全過；`npx tsc --noEmit` 無錯；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔）：
- 正式站 Playwright（430×932、zh-HK）4 個地圖跨線組合全過：大阪環状線→1号線(御堂筋線)（大阪 154 米）、京都烏丸線→東西線（烏丸御池 66 米）、横浜根岸線→みなとみらい21線（横浜 115 米，太近線頭提示正確）、名古屋東山線→名古屋本線（名古屋 131 米）。
- 地圖「名古屋東山線→金山（名古屋本線）」流程：起站選名古屋東山線，目的地金山用新的落車線選單指名古屋本線，按「改用轉線設定」後自動接駁「名古屋 轉 名古屋本線」，全程無 JS 例外。
- 文字轉線 10 個不同地區組合全過：札幌南北線→東西線（大通 17 米）、仙台南北線→東西線（仙台 24 米）、福岡空港線→七隈線（博多 213 米）、神戸西神線→海岸線（新長田 208 米，太近線頭提示正確）、大阪御堂筋線→四つ橋線（梅田 451 米，另有本町 358 米、難波 247 米、大国町）、大阪御堂筋線→中央線（本町 226 米）、名古屋東山線→名古屋本線（名古屋 131 米）、東京半蔵門線→副都心線（渋谷 141 米，太近線頭提示正確）、東京山手線→丸ノ内線（新宿 307 米）、横浜根岸線→みなとみらい21線（横浜 115 米）。
- 新宿中央線→東京丸ノ内線文字流程：新宿 262 米，太近線頭提示正確；車票相片「鳥羽→松阪」回歸：上車站鳥羽、落車站松阪、櫛田提醒、15 站、GPS 可用、無 JS 例外。
- 截圖：`v15-大阪環状線-御堂筋線.png`、`v15-京都烏丸線-東西線.png`、`v15-横浜根岸線-みなとみらい.png`、`v15-名古屋東山線-名古屋本線.png`、`v15-map-crossline-nagoya.png`、`v15-shinjuku-text.png`、`v15-ticket-regression.png`，以及 `v15-prod-*.png` 多地區截圖。

部署：
- Workers `japan-train-reminder-assets` 先建立 version 15 `b327e705-d8dc-4961-b184-58345ea66954`（deployment `ea60a355-2c1b-4d89-a458-9daec9d84752`，100%），上載 10 個資產（3 個 bucket）；其後建立 version 16 `22b074c3-5220-4bb1-b034-57b4ddeca37b`（deployment `d2082ec9-776d-442f-98cd-78de59a63c84`，100%），上載 7 個改動資產（3 個 bucket：`/route-map/index.html` MD5 `421a990f06ff99a92dd18aec6d2bbf45`、`/index.html` `22f41ee921bdf6c65ed9ed8134d34f70`、`_next/static/chunks/app/page-03c3d3b6ebf1cb81.js` `e0101d8bd7743da494b99fdccb385381`；`/index.txt` `fbf86e3614d9cd36556d48e8c16917fa`、`/404.html` `81bf836ebbff6d29a73f4b3a7857ab88`；`/route-map/map-picker.css` `ba97cb1164c17d6647c834148cc844a7`、`/route-map/map-picker.js` `80326fefb92e167b99c656a447cbf7c1`）。
- 正式站以瀏覽器 UA 加 `-L` 核對：上述 7 個資產及 `/data/lines.json`、`/data/stations.json` 全部 HTTP 200，MD5 與本機完全相同；`/hk/` MD5 保持 `e89a692518f9f24d5ed280460e656ec9`，香港檔案未改。
- 回滾點：version 15 `b327e705-d8dc-4961-b184-58345ea66954`（deployment `ea60a355-2c1b-4d89-a458-9daec9d84752`）、version 14 `4895ec40-9cb4-4c59-b5e3-0ee33ccf4c99`（deployment `7805f0ff-5037-4eb3-8444-f9f2c648bcef`）、version 13 `205fc418-4fde-4f19-b2dc-0d37983921e4`（deployment `da5467c0-124c-45f6-ad8c-12b8c442072f`）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 仍有 538 筆目錄站線沒有 `pathId`，主要是 JR 各線未完整覆蓋；沒有路段的路線不能自動接駁，不是所有「換乘案內」組合都已覆蓋。
- 這不是完整轉乘規劃系統：只處理目錄中有連續路段、站名／別名相符、步行 ≤800 米的交會站；不計車費、班次、月台、閘內外轉乘或步行通道。
- 地圖同名站 300 米內會合併為一點；同名但實際距離較遠的站（例如新宿部分路線）仍是多個搜尋結果，需看搜尋結果的路線名揀正確點。
- 轉車站太近線頭時只能照樣開始，不會假裝有提前 2 站提醒；畫面上會明示。

## 2026-12-04 日本版地圖：停止把轉乘用車站連線畫成軌道（version 17）

使用者回報：地圖跟之前不同，之前仍可看到路徑，現在很亂，把車站用直線連在一起，質疑是否故意改差。

根因（不是地圖底圖或 Leaflet 設定被改）：
- version 15 為跨線轉乘補入 45 條「鉄道駅LOD」路段（`x9000`–`x9044`：42 條地下鐵＋JR 山手線＋京都市烏丸線、東西線）。這些路段的 `vertices` 只有各站座標，站數等於頂點數，沒有真實軌道折線。
- `buildMapData` 原本把所有有 2 個以上頂點的路段加入 `tracks`，於是這 45 條路段被逐站直線連起，疊在原本 767 條國土數值情報 N02 真實軌道上，造成大量直線和雜亂。原有 767 條路段的 `source` 為 `null`，幾何正常，不是問題來源。
- 路線索引 `routes`／`routesByPoint` 本身正常，轉乘功能沒有壞；問題只在「畫在地圖上的軌道」多了合成直線。

修正（`public/route-map/map-data.js`、`lib/map-data.test.ts`）：
- `RailwayLine` 型別加入 `source?: string`。
- `buildMapData` 只在 `latlngs.length >= 2 && line.source !== "鉄道駅LOD"` 時加入 `tracks`；45 條路段仍完整保留在 `routes` 及站點索引，供轉乘計算使用，只是不再畫線。
- 新增測試「omits synthetic station-to-station tracks from imported transfer routes」：同一組站同時有 imported（`source:"鉄道駅LOD"`）及 actual 路段時，`tracks` 只有 actual，`routes` 仍有 imported 及 actual。

驗收（本機及正式站）：
- `npx vitest run lib/map-data.test.ts`：25 項全過；`npm test -- --run`：21 檔 214 項全過；`npx tsc --noEmit` 無錯。
- `JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。以 node 直接 import `buildMapData` 核對：lines 812、tracks 767、points 8690、routes 809；即 45 條合成路段已不再產生軌道，路線索引不變。
- 本機 4176 預覽及正式站 Playwright（430×932）東京、大阪地圖：底圖、站點正常，沒有新增直線雜亂；隱藏底圖後仍見 767 條真實軌道，canvas 有軌道像素。
- 正式站 version 17 重跑 5 個跨線地圖組合全過：大阪環状線→1号線(御堂筋線)（大阪 154 米）、京都烏丸線→東西線（烏丸御池 66 米）、新宿中央線→東京丸ノ内線（新宿 262 米，太近線頭提示正確；丸ノ内線正是新補 45 條之一，證明不畫線後轉乘仍可用）、横浜根岸線→みなとみらい21線（横浜 115 米，太近線頭提示正確）、名古屋東山線→名古屋本線（名古屋 131 米）。全部無非 MTR／CORS 的 JS 例外。
- 截圖：`map-before-v16-東京.png`、`map-zoom-before-v16.png`（修正前直線較多）、`map-fix-東京.png`、`map-fix-大阪.png`、`map-zoom-after-v17.png`、`map-zoom-after-v17-prod.png`（修正後）、`v17-prod-*.png`（5 個正式站轉乘組合）。

部署：
- 建立 Workers version 17 `40f25b12-6889-487a-a4b6-62ef5b6fc7ea`，deployment `be15d91e-b1e8-4f41-a780-98650a4ff73b`，100%。
- 上載 4 個改動資產（3 個 bucket）：`/route-map/map-data.js` MD5 `41bd8956c7b54eeb9666133703fc57e5`、`/index.html` `28e9cb023793654cb407d676ede1aba6`、`/index.txt` `7213abe9c46d5ae8b58fc2891e6e1b48`、`/404.html` `61e1218e7a013a7b123cf7a4a7b935dd`。首頁 HTML 只有 Next.js build ID 由 `oYJbROAJGinajmCkY9CLT` 改為 `woDO3wmsis86EaQnZFcUT`，chunk 清單與 page chunk `e0101d8bd7743da494b99fdccb385381` 不變。
- 正式站以瀏覽器 UA 加 `-L` 核對：上述 4 個資產 HTTP 200，MD5 與本機完全相同；`/data/lines.json` `51388fab8db865f69b56f3a3d6c41f3b`、`/data/stations.json` `fb9cd87eee7df8d7ef4800e051a49559`、page chunk `e0101d8bd7743da494b99fdccb385381` 全部 200；`/hk/` MD5 保持 `e89a692518f9f24d5ed280460e656ec9`，香港檔案未改。
- 回滾點：version 16 `22b074c3-5220-4bb1-b034-57b4ddeca37b`（deployment `d2082ec9-776d-442f-98cd-78de59a63c84`）、version 15 `b327e705-d8dc-4961-b184-58345ea66954`（deployment `ea60a355-2c1b-4d89-a458-9daec9d84752`）、version 14 `4895ec40-9cb4-4c59-b5e3-0ee33ccf4c99`（deployment `7805f0ff-5037-4eb3-8444-f9f2c648bcef`）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 這 45 條「鉄道駅LOD」路段只作轉乘索引，不會在地圖上畫出自己的路線；地圖仍以 N02 真實軌道及 OpenStreetMap 底圖顯示。若日後匯入的路段有真實折線，不應再用 `source` 一刀切排除，應改為檢查頂點是否等於站座標。
- 地圖同名站 300 米內會合併為一點；同名但實際距離較遠的站仍是多個搜尋結果，需看搜尋結果的路線名揀正確點。
- 這不是完整轉乘規劃系統：只處理目錄中有連續路段、站名／別名相符、步行 ≤800 米的交會站；不計車費、班次、月台、閘內外轉乘或步行通道。

## 2026-12-04 日本版自動轉乘：由起訖站規劃 0–2 次轉車（version 18–20）

使用者回報：轉車功能仍待改進，「做唔到我要嘅效果再做過」。之前的轉線面板只提供人手逐段選交會站，沒有由起點及目的地自動找路線；由地圖或車票按「改用轉線設定」亦會丟失上車站，短段播放更會因負索引 crash。

根因：
- `sharedTransferOptions` 只按同一路段的交會站產生選項，要求使用者自己選轉車站；跨公司、同名不同站、步行接駁及兩次轉乘都沒有路線搜尋。
- `TicketJourneyPanel` 的 `onTransfer` 只帶目的地，沒有把 `mapOrigin` 或車票上車站帶入轉線狀態。
- 短段（目的地索引 < 2）播放時，`formalText`／`ride-journey` 用負索引取站名，會出現 `Cannot read properties of undefined (reading 'name')`。

改法：
- 新增 `lib/auto-transfer.ts`：以 10,150 筆目錄建圖。同路段相鄰站為 1 站邊；同公司同線不同路段共用站為免費 `continue`；同名／別名站步行 ≤800 米為 `transfer`（成本 8＋米/100）。Dijkstra 最多 2 次轉乘，回傳最多 8 條路線，按轉乘次數、總站間數、步行距離排序；每段是一個 `TicketJourney`，附轉車步行距離、總站間數及 `alertable`。
- `lib/journey.ts` 新增 `buildLegJourney(origin, destination, pathIds)`：同路段用完整幾何並合成目錄缺失的中途站；跨路段用 `optionFromChain`；地鐵 grade C 改為 `warn`（可開始＋顯示警告），其他不合規等級仍 `blocked`。
- `components/TripApp.tsx`：新增 `autoRoute`、`autoLegIndex`；`applyAutoRoute` 接好第一段，`advanceAutoLeg` 處理「我已轉車，繼續下一段」，GPS／播放／手動會自動續段；轉線面板新增 `[data-auto-route="options"/"0"…/"active"/"current"/"next"/"clear"/"none"]` 自動路線卡；原有人手轉車清單收在「手動選轉車站（可選）」details，作後備。
- 車票及地圖入口的 `onTransfer` 會帶入 `mapOrigin` 或車票上車站，不再清空 riding；短段現在可開始，顯示「下一站就是轉車站／目的地，不能提前 2 站提醒」；`formalText`、`ride-journey` 修正負索引。
- `lib/transfer-options.ts` 匯出 `transferGroup`，補充別名：神戸三宮→三宮、JR難波→難波、上野／京成上野／上野御徒町→上野、日本橋／近鉄日本橋→日本橋、天神／天神南／西鉄福岡（天神）→天神。
- 地圖沿線面板：同名站有多條線時提示「先在上面揀正確路線，再按『設為起站』」；設定起站後保留 `originRoute`，不再跳回第一條線。自動路線卡的每段站數改為「站間數」（`rows.length - 1`），與總站間數一致。

驗收（本機）：
- `npx tsc --noEmit` 無錯；`npm test -- --run` 22 檔 222 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 新增 `lib/auto-transfer.test.ts` 8 項：大阪環状線→御堂筋線（梅田）、新宿中央線→丸ノ内線（新宿）、四条烏丸線→三条京阪東西線（烏丸御池，2 段）、横浜根岸線→みなとみらい（横浜）、名古屋東山線→名古屋本線（名鉄名古屋）、品川山手線→羽田空港第1ターミナル（2 次轉乘：大崎、天王洲アイル）、直達、無路段站回傳空。
- Playwright 本地（420×900）5 組自動路線、兩次轉乘三段、短段播放及續段、GPS 模擬、地圖沿線揀站帶入上車站、人手轉車後備、取消自動路線全部通過。

驗收（正式站 v20，Chromium 420×900）：
- 5 組自動路線：大阪→心斎橋（轉 1 次，梅田 154 米，3 站間）、四条→三条京阪（2 段，烏丸御池 66 米）、新宿→東京（新宿 262 米，丸ノ内線 9 站間）、横浜→元町・中華街（横浜 115 米）、名古屋→金山（名鉄名古屋 131 米）；套用後 GPS 可用。
- 品川→羽田空港第1ターミナル：2 次轉乘 3 段（大崎、天王洲アイル），三次「繼續下一段」正常。
- 地圖沿線揀站：新宿中央線起、東京丸ノ内線落，先選中央線再設起站；按「改用轉線設定」顯示「現在這條線：東日本旅客鉄道 · 中央線」，自動路線為轉 1 次（新宿 262 米、丸ノ内線 9 站間）。
- 車票相片「鳥羽→松阪」：上車站鳥羽、落車站松阪、櫛田提醒、15 站；按開始後 GPS 進入 `watching`，無 JS 例外。
- 短段播放（四条→烏丸御池）不再 crash，可續到第 2/2 段；正式站無非 MTR／CORS 的 JS 例外。

部署：
- version 18 `b67ce77f-167d-4550-b6e9-712ea30dd72b`（deployment `6f90e627-1da2-468b-b7b8-c42e6673ef79`）：上載 `/index.html` `dd0be7b2844f4acc61bfafec24e2e8f2`、`/index.txt` `c9ba47a98d9131d4bfb67a8cf4f74355`、`/404.html` `caf95b9173867cea261c90f6d9312918`、page chunk `page-2e786e4c5ee3cbdf.js` `a410f580daec2c0e08bb2a15228b2205`。
- version 19 `da3f5853-aa98-4b92-9386-c4a9ece47f82`（deployment `a6611436-d18e-4ade-9a39-067583e761ac`）：修正站數顯示；上載 `/index.html` `3a8e5fbd9b83537eaf8c8c80b55a17f4`、`/index.txt` `3aa81bd73cd6b2d53f50fb2ff314831e`、`/404.html` `8c032ee43b85ff18bd1464dd55fc185b`、page chunk `page-217a4e1516869ef0.js` `5c1817d7bb3cdd6a0d9f87a8207089eb`。
- version 20 `81450c25-5084-4571-bf0e-8d1b5e916769`（deployment `f135423e-05a7-43c1-8939-8885b1322e81`，現時 100%）：地圖提示及保留起站路線；上載 `/index.html` `495768a446a5e20640a3d9500bf6c669`、`/index.txt` `0740de01a769090c1ee52682e7af9475`、`/404.html` `954a6845a73ce58902fc3ed155ea981f`、`/route-map/map-picker.js` `31cdae403aef522a155036947917b97c`。
- 正式站以瀏覽器 UA 加 `-L` 核對：以上資產全部 HTTP 200，MD5 與本機相同；page chunk `page-217a4e1516869ef0.js` `5c1817d7bb3cdd6a0d9f87a8207089eb`；`/hk/` MD5 保持 `e89a692518f9f24d5ed280460e656ec9`，香港檔案未改。
- 回滾點：version 19 `da3f5853-aa98-4b92-9386-c4a9ece47f82`（deployment `a6611436-d18e-4ade-9a39-067583e761ac`）、version 18 `b67ce77f-167d-4550-b6e9-712ea30dd72b`（deployment `6f90e627-1da2-468b-b7b8-c42e6673ef79`）、version 17 `40f25b12-6889-487a-a4b6-62ef5b6fc7ea`（deployment `be15d91e-b1e8-4f41-a780-98650a4ff73b`）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 仍有 538 筆目錄站線沒有 `pathId`，沒有路段的路線不能自動接駁；不是所有「換乘案內」組合都覆蓋。
- 只覆蓋目錄中有連續路段、站名／別名相符、步行 ≤800 米的交會站；最多 2 次轉乘；不計車費、班次、月台、閘內外轉乘、步行通道或實時延誤。
- 同名站多條線的路段可能各自成小段，地圖沿線清單會以其中一段顯示；自動轉乘會用圖繼續走其他路段。
- 短段只能照樣開始並顯示「不能提前 2 站提醒」，不會假裝有足夠站數。

## 2026-12-05 日本版轉車畫面：全站路線圖＋放大縮細（version 21）

使用者回饋：轉車畫面仍太複雜，初用者不明白；要求加圖片顯示路線相交車站。確認設計後再要求「全站路線圖＋放大縮細」：全覽要見到所有站（例如 15 站），縮細後可放大睇清楚，轉車站要顯示相交線，轉車後整段也要顯示。

改法：
- 新增 `lib/auto-route-diagram.ts`：把 `AutoTransferRoute` 轉成垂直全站點列。同站轉車共用一行；不同站名轉車加上車站行及虛線步行連線；同名但不同公司／路線 ID 的轉車站（例如大崎、天王洲アイル）只佔一行，不再重複。每行有 `top` 位置，轉車行用較大行距，避免「轉車站」標籤、站名及步行距離互相重疊。最後一段落車後的站內步行（例如心斎橋 158 米）顯示為「落車站」加步行距離，不再標成另一個轉車站。
- 新增 `components/AutoRouteDiagram.tsx`：`"use client"` 全站路線圖。工具列 `− 100% ＋ 全覽`；雙指 pinch；放大後可在 viewport 內拖動睇全程；`全覽` 一次過顯示整條路線。15 行路線自動縮至約 86%，仍然可讀；3 行路線保持 100%。元件有 `data-auto-route="diagram"`、`data-auto-route-zoom="out"/"in"/"fit"`、`data-auto-route-station` 等測試選擇器；已過段淡化，當前段淡綠底及「· 現在」。
- `components/TripApp.tsx`：預設只顯示一條推薦路線卡（大站名、大「用這條路線」掣），其他路線收在「其他路線（N）」details；套用後顯示當前段、步行距離、`我已轉車，繼續下一段` 及 `取消自動路線`。只列出 `totalStops > 0` 的路線，隱藏只有起點步行、沒有實際車程的假路線。
- `lib/auto-transfer.ts` 新增 `autoRouteTransferCount()`：只計算真正接上另一段車的轉車；最後落車後的站內步行不計作多一次轉車。例如大阪環状線→御堂筋線經梅田顯示「轉 1 次」，替代路線經大正、心斎橋站內步行亦顯示「轉 1 次」，不會顯示「轉 2 次」。
- `app/globals.css`：新增 `.auto-route-*` 樣式（路線卡、工具列、縮放按鈕、viewport、軌道、相交線、虛線步行線、站點、轉車標籤、步行距離、路線名標籤、提示）。套用掣、續段掣及當前段加入 `scroll-margin-bottom: 11rem`，避免被底部固定工具列遮住。

驗收（本機）：
- `npx tsc --noEmit` 無錯；`npm test -- --run` 23 檔 227 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 新增 `lib/auto-route-diagram.test.ts` 5 項：大阪→心斎橋首段步行 154 米；品川→羽田 15 個停站、3 段、同名轉車站只佔一行；大阪替代路線最後站內步行顯示為落車站；直達路線；線色穩定。
- 本機 Playwright（420×900）：大阪→心斎橋（全覽、＋/−/全覽、步行轉車 154 米、套用後當前段）；梅田→心斎橋直達（100%、直達、其他路線）；品川→羽田（13 行、3 段、86%、pinch 至 155%、放大後 scrollHeight 950、套用及續段高亮）；其他路線 details 及替代路線；全部通過。
- 截圖：`v21-card-osaka.png`、`v21-card-direct.png`、`v21-haneda-fit.png`、`v21-haneda-active2.png`、`v21-osaka-alt.png`。

驗收（正式站 v21，Chromium 420×900，hasTouch）：
- 大阪→心斎橋：顯示「轉 1 次」、大阪→梅田「步行轉車」、154 米、5 行；放大 120%、全覽 100%；套用後當前段「1号線(御堂筋線)，梅田→心斎橋」。
- 品川→羽田空港第1ターミナル：顯示「轉 2 次」、13 行、3 段、86%；大崎及天王洲アイル各一行，站內步行 38 米／239 米；pinch 至 155%，可拖動；套用後第 1/3 段、按續段後第 2/3 段，active/passed 行數正確。
- 品川→田端（山手線直達）：17 行全部顯示，全覽 77%，由品川到田端一目了然；證明十幾站的路線不會再被切走或重疊。
- `/hk/` 標題「港鐵終點提醒」，MD5 保持 `e89a692518f9f24d5ed280460e656ec9`，香港版未改。
- 截圖：`v21-prod-osaka-active.png`、`v21-prod-haneda-active.png`、`v21-prod-haneda-page.png`、`v21-prod-yamate-17.png`。

部署：
- 建立 Workers version 21 `ca22e438-5616-43d5-ae8f-5696ac9e9de5`，deployment `79991006-035f-4fc7-87d4-20838a97f600`，100%。
- 上載 5 個改動資產（3 個 bucket）：`/index.txt` MD5 `a6f5cd148ad88655cc0b51203f6504b0`、`/_next/static/css/e7f00140c5df10c2.css` `ef084163c516265e8f8ee6f5a7b8faf8`、`/index.html` `8fb5e2a1fc78cceda9a8937ed0d706f1`、`/_next/static/chunks/app/page-528c74a3bb1f6b09.js` `aaa0e7a701bebc3abd185e73da489d51`、`/404.html` `194972e5b5908dd9f0f83f85e3e31382`。
- 正式站以瀏覽器 UA 加 `-L` 核對：上述 5 個資產全部 HTTP 200，MD5 與本機完全相同；`/hk/` MD5 保持 `e89a692518f9f24d5ed280460e656ec9`。
- 回滾點：version 20 `81450c25-5084-4571-bf0e-8d1b5e916769`（deployment `f135423e-05a7-43c1-8939-8885b1322e81`）、version 19 `da3f5853-aa98-4b92-9386-c4a9ece47f82`（deployment `a6611436-d18e-4ade-9a39-067583e761ac`）、version 18 `b67ce77f-167d-4550-b6e9-712ea30dd72b`（deployment `6f90e627-1da2-468b-b7b8-c42e6673ef79`）、version 17 `40f25b12-6889-487a-a4b6-62ef5b6fc7ea`（deployment `be15d91e-b1e8-4f41-a780-98650a4ff73b`）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 路線圖是垂直示意，不是按地理比例；站距、彎位及實際月台位置不按地圖顯示。
- 同名轉車站只按目錄名稱及 800 米內步行連線合併；同名但相距較遠的站仍可能各自一行。
- 自動路線仍受目錄路段限制，最多 2 次轉車；不計車費、班次、月台、閘內外轉乘、步行通道或實時延誤。
- 15 行以上路線會縮至 35%–80% 左右；可放大及拖動，但字體會隨縮放變小，這是「全覽＋放大」的取捨。

## 2026-12-05 日本版地底冇 GPS 唔再逼手動：按上車站、方向及站序推算（version 22／23）

使用者指出：香港地鐵在地底一樣冇 GPS，但香港版照樣知道位置，日本版卻經常叫用家手動報站。外國遊客唔識日文，逼佢手動揀站冇意義；要求日本版在地底斷 GPS 時，自己按行駛方向及站序推算，不要加免責條款式的手動入口。

改法：
- `lib/matcher.ts`：`MatcherState` 新增 `anchorIndex`、`anchorAtMs`、`lastFixAtMs`、`estimated`。新增 `startAtOrigin(prev, line, atMs)`：上車站即起點、方向順行、armed。新增 `stationFromElapsed()` 按 `gapSeconds` 推算。`applyClock` 改為：未 armed、錯線或方向相反時唔動；最近 GPS 20 秒（`GPS_GRACE_MS`）內唔用時鐘推算；由 anchor 推算已過站，封頂於 `destinationIndex`（唔越過已選落車站）；到達或跳過提醒點都會出 `formal`／`arrived`；跳站但線序解釋唔到時保留原位，唔再問用家。GPS 正常時更新 anchor 並 `estimated=false`；GPS 跳站可推斷最多 4 個中間站。
- `components/TripApp.tsx`：`resetMatcher` 用 `startAtOrigin`；`beginWatch` 先開前景 timer 再開 GPS，冇 geolocation 都照推算；`failWatch` 唔再停行程、唔再顯示手動；刪除「請你確認」ask 介面、`replyAsk`、「不用定位，手動報站」「開始手動行程」「繼續已設定行程：手動報站」及 subway/tunnel 手動卡。行車時標題顯示「定位提醒中・站序推算」，底部按鈕「站序推算中」，無 GPS 提示「位置按上車站、行駛方向及站序推算。」；`data-train-source="estimated"`。`formal`／`arrived` 時自動關閉螢幕保護；回前台時由 `heldStationIndex` 重新 anchor。手動模式代碼仍在，但已無 UI 入口。
- `components/TicketJourneyPanel.tsx`：刪除 `data-ticket-start="manual"` 掣及「改用手動報站」字眼；blocked 時顯示「這段資料不足，未能開始」；warn 改為「仍會照樣開始，程式會按行駛方向及站序修正。」。
- `lib/catalog.ts` `startMode()`：grade C 且 reason 為 subway/tunnel → `auto`。`lib/journey.ts`：`buildLegJourney` 同路段 subway/tunnel 唔再 `warn`；`buildTicketJourney` 對 subway/tunnel 放行，其他 C 仍 block。
- 測試更新：`lib/matcher.test.ts` 改寫 teleport、GPS 時鐘推算、兩站跳站、subway/tunnel 開始，新增 `underground estimate` 3 項（無 GPS 由上車站推算到提醒及到達、最近 GPS 優先、中途落車站封頂）；`lib/manual.test.ts` 銀座線 `startMode` 改 `auto`；`lib/journey-panel.test.ts` 改為 `not.toContain('data-ticket-start="manual"')`。

驗收（本機）：
- `npx tsc --noEmit` 通過；`npm test -- --run` 23 檔 230 項全過；`JTR_EXPORT=1 npm run build` 成功 81 檔。
- 本機 Playwright（420×900，`page.clock`＋geolocation 失敗模擬）：銀座→上野（銀座線，8 站，末広町提醒）開始後標題「定位提醒中・站序推算」、無手動按鈕、`SOURCE estimated`；185 秒後下一站日本橋；提醒點橫額「進入末広町。目的地上野還有 2 站：上野広小路、上野。」（螢幕保護已自動關閉）；再 360 秒後「進入上野。行程結束。」。GPS 正常測試：銀座 fix、京橋 fix 後 400 秒無 fix 推算到神田，上野 fix 到達。
- 截圖：`v22-underground-start.png`、`v22-underground-trigger.png`、`v22-underground-arrived.png`、`v22-gps-arrived.png`。

驗收（正式站，Chromium 420×900，hasTouch）：
- 銀座→上野地底模擬：面板冇「手動」字眼、`data-ticket-start="manual"` 0 個；開始後顯示「定位提醒中・站序推算」「位置按上車站、行駛方向及站序推算。」；`SOURCE estimated`、下一站京橋、剩餘 7 站；185 秒後日本橋、剩 6 站；905 秒後橫額「進入末広町。目的地上野還有 2 站：上野広小路、上野。」；再 360 秒後行程結束。
- `/hk/` 已還原：HTTP 200、MD5 `e89a692518f9f24d5ed280460e656ec9`、標題「港鐵終點提醒」。
- 截圖：`v22-prod-underground-start.png`、`v22-prod-underground-trigger.png`、`v22-prod-underground-arrived.png`、`v22-prod-hk.png`。

部署及 `/hk/` 404 事件：
- 首次只上載 4 個改動資產建立 version 22 `1661f19a-a5ea-4ec3-a52d-83316702c35c`（deployment `c622d51e-2e7f-4cf9-87dd-7d8f88747365`，100%）。主要資產全部 200 且 MD5 吻合，但 `/hk/` 回 404——只上載改動資產的新版本唔會自動繼承舊版本未提及的檔案。
- 補救：用 81 檔完整 manifest 發 `assets-upload-session`，Cloudflare 回 `buckets: []`（全部資產已存在），直接以完成 jwt 建立 version 23 `5382ca3d-c15e-4409-b57f-9d4c9734091a`，deployment `3562ddf9-0ff7-4fe9-8cbc-e29c2b7c97f7`，100%。核對 `/` `680a7a76699178c90e60e4f215720ac2`、`/index.txt` `c9ddf9d4d3a86d409fe51a13e22172e8`、`/404.html` `e4113e2ce8de22f20764713782065eb6`、page chunk `2580824aff1b49cc77195316ab68ca3c`、`/hk/` `e89a692518f9f24d5ed280460e656ec9`、`/route-map/index.html`、`/data/lines.json`、OCR 模型及 Tesseract 全部 HTTP 200，MD5 吻合。
- 教訓：以後每次建立新 version 必須用當時 `out/` 的完整 manifest，不可只列改動檔案；建立後必須核對 `/hk/` 等未改路徑。
- 回滾點：version 22 `1661f19a-a5ea-4ec3-a52d-83316702c35c`（deployment `c622d51e-2e7f-4cf9-87dd-7d8f88747365`，注意此版本缺 `/hk/`）、version 21 `ca22e438-5616-43d5-ae8f-5696ac9e9de5`（deployment `79991006-035f-4fc7-87d4-20838a97f600`）、version 20 `81450c25-5084-4571-bf0e-8d1b5e916769`（deployment `f135423e-05a7-43c1-8939-8885b1322e81`）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 站序推算依賴 `gapSeconds`；只有 16 條線有公開班表，其餘用預設 180 秒，實際班距不同時推算可能偏早或偏慢。
- GPS 恢復後會以真實位置重新 anchor；若推算已越過實際位置，畫面可能跳回較前站。
- 推算只會向前，不會倒退；搭錯方向時要按「重置」重新開始。

## 2026-12-05 揀唔到路線要講原因＋畫斷點圖（功能 v23，Workers version 24）

使用者指出：起點／終點揀咗，但兩條線根本駁唔埋、或者該站今日去唔到時，畫面只係一團混亂，冇講原因。要求程式碼最起碼講出「點解去唔到」，最好用圖畫出條線喺邊度斷開，令用家「得個知字」。同時要判斷呢個做法有咩限制。

改法：
- 新增 `lib/route-failure.ts`：`explainRouteFailure(originRows, destinationRows, {serviceSkip?})` 以 N02 站序建立線路圖（同公司同名站接駁、同公司端點、800 米內同名站轉乘），用 0-1 BFS 找最少轉乘線路，再分七類：
  - `missing-data`：站序資料不足，連一條線都砌唔到。
  - `missing-line-data`（同屬 missing-data）：同一條線有一站未連到站序，標題「呢條條線嘅站序資料未齊」。
  - `same-line-gap`：同一條線站序中間有缺口。
  - `no-interchange`：兩條線最近嘅站都超過 800 米步行轉乘範圍，會列出最近站名及距離。
  - `too-many-transfers`：有線路但最少要轉 3 次，超過程式 2 次上限，會列出最短線路。
  - `data-gap`：線路駁得埋，但中間有站序資料缺口，砌唔出完整車程。
  - `service-skip`：班表顯示該班車唔停站。
- 新增 `components/RouteFailureDiagram.tsx`：紅色斷點卡，上車線／落車線各列最多 4 個站（線色圓點），中間虛線「✕ 未找到連接」，下方顯示最近距離、最短線路及可行改法。卡上只有一個 `data-route-failure={kind}`，圖本身 `data-route-failure-diagram="on"`。
- `lib/line-color.ts`：由 `auto-route-diagram.ts` 抽出 `autoRouteLineColor` 及顏色表，兩張圖共用；`auto-route-diagram.ts` 保留 re-export，舊測試不受影響。
- `lib/journey.ts`：`JourneyProposal` 新增 `failure: RouteFailure | null`；coverage-unavailable 及 service-does-not-stop 時，按 identity ids 篩選同名站後填 `proposal.failure`。
- `components/TicketJourneyPanel.tsx`：失敗時顯示斷點圖，`nextStep` 改為「未接得埋：下面係斷點同可行改法。」；「試吓轉線設定」只在 `service-skip`／`data-gap` 出現，因為這兩類仍可能砌出可行轉車路線。
- `components/TripApp.tsx`：轉乘模式無可用路線時，用 `explainRouteFailure([riding],[selected])` 產生 `autoFailure` 並顯示斷點圖；`no-interchange`／`too-many-transfers` 時隱藏無用的「手動選轉車站」清單，有資料缺口時仍可手動。
- `app/globals.css`：新增 `.route-failure-*` 紅卡、站線、虛線斷口及提示樣式。

驗收（本機）：
- `npx tsc --noEmit` 通過；`npm test -- --run` 24 檔 236 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 新增 `lib/route-failure.test.ts` 6 項：線路駁唔埋、轉車超限、同線站序缺口、資料缺口、班次唔停站、資料不足。
- 本機 Playwright（420×900）：
  - 品川→青梅（山手線→青梅線）：`no-interchange`，最近「新大久保 ↔ 福生 約 34 公里」，起動掣 disabled，冇「試吓轉線設定」。
  - 博多→松山（九州新幹線→糸田線）：`too-many-transfers`，「要轉 3 次，超過程式上限」，列出最短線路。
  - 新宿→所沢（山手線→西武新宿線）：`data-gap`，「最短轉 1 次（山手線→西武鉄道·新宿線），中間有站序資料缺口」；按「試吓轉線設定」後推薦路線正常顯示（高田馬場轉車）。
- `explainRouteFailure` 單次約 62ms。
- 截圖：`v23-failure-shinagawa-ome.png`、`v23-failure-hakata-matsuyama.png`、`v23-failure-shinjuku-tokorozawa.png`、`v23-failure-transfer-fixed.png`。

驗收（正式站，Chromium 420×900，hasTouch）：
- 品川→青梅：`KIND no-interchange`、斷點圖 1 個、「最近距離：新大久保 ↔ 福生，約 34 公里」、冇「試吓轉線設定」。
- 博多→松山：`KIND too-many-transfers`、「要轉 3 次，超過程式上限」、最短線路四段、冇「試吓轉線設定」。
- 新宿→所沢：`KIND data-gap`、有「試吓轉線設定」；按下後自動轉乘路線出現（1 個 `data-auto-route="options"`），顯示新宿→高田馬場→所沢、站內步行約 49 米。
- `/hk/`：HTTP 200，標題「港鐵終點提醒」。
- 截圖：`v23-prod-shinagawa-ome.png`、`v23-prod-hakata-matsuyama.png`、`v23-prod-shinjuku-tokorozawa.png`、`v23-prod-transfer-fixed.png`、`v23-prod-hk.png`。

部署：
- 先以 `/tmp/full-manifest.json`（81 檔）發 `assets-upload-session`，回 3 個 bucket、5 個待上載 hash：`/index.txt`、CSS、`/index.html`、page chunk、`/404.html`。上載後最後一個 bucket 回完成 jwt。
- 建立 Workers version 24 `44e9f7de-0efd-4ca6-b854-9f00f5b79e7f`，deployment `f071429e-2711-4b05-a645-c209728ddb13`，100%。
- 正式站以瀏覽器 UA 加 `-L` 核對：`/` `45fc9e1c410064bb40cf7720999eef6b`（6930）、`/index.txt` `34bb412b5a3b628bd25fa3961fe84a94`（3824）、`/404.html` `18114fc2126091e00639458431e41c10`（7335）、page chunk `d59a850ea4311e0f7a0b958a3ad7831a`（143831）、CSS `21a89b96d2f1c1d0a6432a53622aa941`（30173）、`/hk/` `e89a692518f9f24d5ed280460e656ec9`（77515）、`/route-map/map-picker.js` `31cdae403aef522a155036947917b97c`（20025），全部 HTTP 200 且 MD5 吻合。
- 回滾點：version 23 `5382ca3d-c15e-4409-b57f-9d4c9734091a`（deployment `3562ddf9-0ff7-4fe9-8cbc-e29c2b7c97f7`，功能 v22，`/hk/` 正常）、version 22 `1661f19a-a5ea-4ec3-a52d-83316702c35c`（deployment `c622d51e-2e7f-4cf9-87dd-7d8f88747365`，注意缺 `/hk/`）、version 21 `ca22e438-5616-43d5-ae8f-5696ac9e9de5`（deployment `79991006-035f-4fc7-87d4-20838a97f600`）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 只用 N02 站序及站名／公司資料，不計車費、班次時刻、月台、閘內外轉乘、步行通道、實時延誤或施工停駛。
- 轉乘只認同公司同名站、同公司端點，以及 800 米內同名站；超過 800 米當作駁唔埋，會顯示最近距離。
- 最少轉乘線路最多支援 2 次轉車；3 次以上會如實說「超過程式上限」，不會假裝有路。
- 班次唔停站資料只在有公開班表的線路可用；其餘線路只能報站序缺口或資料不足。
- 斷點圖是示意圖，不是地理比例；每邊最多列 4 個代表站，其餘以「… 其餘 N 站」表示。

## 2026-12-06 簡化介面＋修正山手線直達誤報（功能 v24，Workers version 25）

使用者指出介面太複雜，未開始已經有一大堆文字、解釋、免責條款。本版目標是「一打開就知做乜」：首頁只留入口，選站後只留已選站，失敗只留斷點圖及最近距離，底部只留一個開始掣，其餘收進「詳細」「更多」或文字連結。

改法：
- `app/page.tsx`：地方選擇頁只剩標題「終點前提醒」及「日本 ›」「香港 ›」，刪除說明文字。
- `components/TripApp.tsx`：
  - 首頁兩個大掣「沿線揀站」「車票相片」；「地圖自由揀站」改細文字連結；刪除「畫面保持開啟」「輸入目的站，或拍車票帶入行程。」等長說明及 `top-scan-actions`／`map-actions`／`map-actions-note`。
  - 選站後只顯示已選站，其他結果收進「其他結果（N）」details；已選站卡不再顯示「已選」。
  - 目的地欄位一律叫「落車站」，placeholder「輸入站名，例如 青梅」；有行程面板或已在地圖揀落車站時，隱藏重複的落車站輸入欄。
  - 刪除底部「繼續設定／開始提醒」setup dock；`showDock = mode !== "idle" || Boolean(target && !journeyTicket && !transferOn)`，dock 只留一個大掣「開始提醒」及文字「播放示範」，行車時只留「停止提醒」。
  - 轉線面板只留「轉線」標題、當前段「第 n/m 段：線，A → B（轉車／落車）」、短句提示；「要轉線」「取消」改文字掣。
  - 設定 details 標題「設定」，只在有行程資料時顯示；通知說明縮成「離開畫面會暫停定位。」。
- `components/TicketJourneyPanel.tsx`：
  - 刪除 `photo-label`、`nextStep` 及綠色「下一步」框；車站卡下「更改上車站／在地圖更改落車站」改文字掣。
  - `reasonText` 改短句「補上車站。」「補落車站。」「上車同落車站相同。」；「試吓轉線」改文字掣；多路段只顯示「邊段？」。
  - 停站設定收進 `<details>`（summary「停站設定：各站停車」）；提醒句「在「X」提醒落車」；停站列表收進「睇停站（N 站）」。
  - 失敗時完全隱藏「開始提醒」掣，避免無用的 disabled 按鈕；成功時只有一個 `journey-start`「開始提醒」，另有「示範」文字掣；「更多」details 內放「改用轉乘設定」。
  - 刪除票面列車收窄提示、`hasUnverifiedTransfer` 提示等長解釋。
- `components/RouteFailureDiagram.tsx`：標題旁不再顯示 detail；只留「最近：A ↔ B · 34 公里」「最短：…」；detail 及 hint 收進「詳細」details；每邊最多 3 站（`lib/route-failure.ts` `MAX_DIAGRAM_STOPS = 3`），其餘顯示「… 其餘 N 站」。
- `app/globals.css`：新增 `.place-pick`、`.home-actions`、`.text-button`、`.map-free`、`.mini-warn`、`.journey-edit`、`.journey-reason`、`.journey-line`、`.journey-choices`、`.journey-start`、`.journey-demo`、`.journey-transfer`、`.journey-stop-choice`、`.result-alternatives`、`.transfer-link` 等簡化樣式；斷點圖縮細（每行 1.35rem、0.9rem 字）。

山手線直達誤報修正：
- 成因：山手線 `x9042` 的 `pathRows` 只有 17 行（品川→田端），但幾何有 30 站（東京→品川）；品川在 `pathRows` 排第 0，`lineIndex` 卻是 6。舊檢查 `pathRows.length !== source.stations.length` 直接否決，令品川→田端永遠報 `same-line-gap`。
- `lib/journey.ts` `proposeTicketJourneys`：改用 `rowAt(lineIndex)` 以 id 對上起點／終點，逐行檢查 `source.stations[row.lineIndex].name` 與行名一致；按 `lineIndex` 切片，缺行以 grade B 合成。只有 `pathRows` 長度與幾何一致且名稱逐行吻合時，才用 path 次序。
- `buildLegJourney` 同線分支亦加 `aligned` 判斷：`pathRows.length === source.stations.length` 且名稱逐行吻合才用 path 次序，否則用 `lineIndex`；known map 相應切換。
- `buildTicketJourney`：合成行（`originalById` 找不到）若 grade B，改為 `warn` 而非 `blocked`；grade C `short` 亦改為 `warn`，與 `buildLegJourney` 一致。結果品川→田端顯示 17 站直達、提醒點「巣鴨」、`startMode: "warn"`，可正常開始。
- 新增 `lib/journey.test.ts` 回歸測試：品川→田端 `options` 有山手線、17 行、首站品川、末站田端、`buildTicketJourney(..., { allStops: true }).startMode === "warn"`。

測試：
- `npx tsc --noEmit` 通過；`npm test -- --run` 24 檔 237 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 本機 Playwright（420×900，hasTouch）：
  - 首頁只有「終點前提醒／沿線揀站／車票相片／地圖自由揀站／落車站」，`DOCK 0`、`SETTINGS 0`。
  - 揀青梅：只顯示「青梅／東日本旅客鉄道·青梅線／其他結果（2）／要轉線」，dock「開始提醒＋播放示範」。
  - 品川→青梅（地圖 postMessage）：`no-interchange` 斷點圖 3 站、「最近：新大久保 ↔ 福生 · 34 公里」、詳細收起、無開始掣、無重複落車站輸入欄。
  - 品川→田端：直達面板、17 站、提醒點「巣鴨」、`START READY true`、只有一個「開始提醒」。
- 截圖：`v24-home.png`、`v24-picked.png`、`v24-failure.png`、`v24-direct.png`。

驗收（正式站，Chromium 420×900，hasTouch）：
- 首頁、揀青梅、品川→青梅 `KIND no-interchange`、品川→田端直達 `START READY true`，全部與本機一致。
- `/hk/`：HTTP 200，標題「港鐵終點提醒」，MD5 `e89a692518f9f24d5ed280460e656ec9` 未變。
- 截圖：`v24-prod-home.png`、`v24-prod-picked.png`、`v24-prod-failure.png`、`v24-prod-direct.png`、`v24-prod-hk.png`。

部署：
- 以 `out/` 完整 81 檔 manifest 發 `assets-upload-session`，回 3 個 bucket、5 個待上載 hash：`/index.txt` `240c51fa…`、page chunk `e18da13d…`、`/index.html` `eacbd330…`、`/404.html` `b6ec84ec…`、CSS `6810ec62…`；上載後最後一個 bucket 回完成 jwt。
- 建立 Workers version 25 `01a6bb0c-c233-4328-851d-4dbb7fba9275`，deployment `5b6bb5f9-66a2-4a5e-9422-b05e381e1211`，100%。
- 正式站以瀏覽器 UA 加 `-L` 核對：`/` `eacbd330e9c6859484f547c4d4f023b7`（6794）、`/index.txt` `240c51fa7af24094777b17e80bf0fda2`（3824）、`/404.html` `b6ec84ec602d1ec50d1b586bfdb6d002`（7335）、page chunk `e18da13dc011edde21483035257aa12b`（137197）、CSS `6810ec62e9d4526c64ac178fb0b55e91`（33119）、`/hk/` `e89a692518f9f24d5ed280460e656ec9`（77515）、`/route-map/map-picker.js` `31cdae403aef522a155036947917b97c`（20025），全部 HTTP 200 且 MD5 吻合。
- 回滾點：version 24 `44e9f7de-0efd-4ca6-b854-9f00f5b79e7f`（deployment `f071429e-2711-4b05-a645-c209728ddb13`，功能 v23）、version 23 `5382ca3d-c15e-4409-b57f-9d4c9734091a`（deployment `3562ddf9-0ff7-4fe9-8cbc-e29c2b7c97f7`，功能 v22，`/hk/` 正常）、version 22 `1661f19a-a5ea-4ec3-a52d-83316702c35c`（deployment `c622d51e-2e7f-4cf9-87dd-7d8f88747365`，注意缺 `/hk/`）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 簡化後「落車站」輸入欄在有行程面板時隱藏；要改站可先按「清除」，或用面板的「在地圖更改落車站」。
- 斷點圖仍是示意圖，不是地理比例；每邊最多 3 站，其餘以「… 其餘 N 站」表示。
- 山手線 `x9042` 的中間站多數是合成 grade B 行，因此全程會顯示「站距短，定位可能偏線；會按站序修正。」，屬預期警告，不是失敗。

## 2026-12-06 日本版轉車上限改為 3 次（功能 v25，Workers version 26）

使用者問點解轉車次數要設上限，並指示「改 3 次」。本版只改日本版；香港版 `/hk/` 仍用另一套固定 2 次轉車演算法，未改。

改法：
- `lib/auto-transfer.ts`：`MAX_TRANSFERS = 2` 改為 `3`。自動轉乘圖搜索而家最多可走 3 條轉乘邊，即最多 4 段車程。
- `lib/route-failure.ts`：`minTransfers > 2` 改為 `> 3`；detail 由「程式最多支援 2 次轉車」改為「3 次」。3 次轉車的路線會交由自動轉乘面板處理，不再誤報超限。
- `components/TripApp.tsx`：無路線提示由「0–2 次轉車路線」改為「0–3 次」。
- 測試：
  - `lib/auto-transfer.test.ts` 新增博多→松山 3 次轉車：4 段、轉車站久留米／夜明／田川後藤寺、線序九州新幹線→久大線→日田彦山線→糸田線。
  - `lib/route-failure.test.ts` 改用青森→松山測 4 次以上超限（實際最短 12 次），detail 檢查「最多支援 3 次」。

驗收：
- `npx tsc --noEmit` 通過；`npm test -- --run` 24 檔 238 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 本機 Playwright（420×900，hasTouch）：
  - 博多→松山：初段顯示 `data-gap` 斷點圖及「試吓轉線」；按下後出現「推薦路線 · 轉 3 次」、四線路線圖；按「用這條路線」後顯示「第 1/4 段：九州新幹線，博多 → 久留米（轉車）」，連續按「我已轉車，繼續下一段」可依序到 2/4、3/4、4/4（糸田線，田川後藤寺 → 松山（落車））。
  - 青森→松山：`too-many-transfers`、「要轉 12 次，超過程式上限」；展開「詳細」見「程式最多支援 3 次轉車」。
- 截圖：`v25-3transfer.png`、`v25-too-many.png`。

驗收（正式站，Chromium 420×900，hasTouch）：
- 博多→松山：`data-auto-route="options"` 1 個、「轉 3 次」、套用後 1/4→4/4 全部正常。
- 青森→松山：`KIND too-many-transfers`、「要轉 12 次」、detail「最多支援 3 次」。
- `/hk/`：HTTP 200，標題「港鐵終點提醒」，MD5 `e89a692518f9f24d5ed280460e656ec9` 未變。
- 截圖：`v25-prod-3transfer.png`、`v25-prod-too-many.png`。

部署：
- 以 `out/` 完整 81 檔 manifest 發 `assets-upload-session`，回 3 個 bucket、4 個待上載 hash：`/index.txt` `bc598cf7…`、page chunk `724b2b72…`、`/index.html` `94dbd1ba…`、`/404.html` `915b856c…`；上載後最後一個 bucket 回完成 jwt。
- 建立 Workers version 26 `8b257bd5-a7c1-4f22-b795-460171f9a105`，deployment `09ee465c-0dae-4299-9f5e-b4a5929be54d`，100%。
- 正式站以瀏覽器 UA 加 `-L` 核對：`/` `94dbd1ba380caa713d66e29a2fe05502`（6794）、`/index.txt` `bc598cf75462feb586b912ec12705a2c`（3824）、`/404.html` `915b856cbd81fc48bef32a4ed4a05402`（7335）、page chunk `724b2b72331d5c14a382f42c9b9c6707`（137197）、CSS `6810ec62e9d4526c64ac178fb0b55e91`（33119）、`/hk/` `e89a692518f9f24d5ed280460e656ec9`（77515）、`/route-map/map-picker.js` `31cdae403aef522a155036947917b97c`（20025），全部 HTTP 200 且 MD5 吻合。
- 回滾點：version 25 `01a6bb0c-c233-4328-851d-4dbb7fba9275`（deployment `5b6bb5f9-66a2-4a5e-9422-b05e381e1211`，功能 v24）、version 24 `44e9f7de-0efd-4ca6-b854-9f00f5b79e7f`（deployment `f071429e-2711-4b05-a645-c209728ddb13`，功能 v23）、version 23 `5382ca3d-c15e-4409-b57f-9d4c9734091a`（deployment `3562ddf9-0ff7-4fe9-8cbc-e29c2b7c97f7`，功能 v22，`/hk/` 正常）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 轉乘仍然只認同名站、別名轉車站或 800 米內步行轉乘；3 次轉車可能包含長距離步行或同名不同站，實際乘車前要核對路線圖。
- 香港版仍是最多 2 次轉車，與日本版不同。

## 2026-12-06 轉車路線套用後保留「播放示範」（功能 v26，Workers version 27）

使用者指出：用轉車模式並套用推薦路線後，「播放示範」不見了，無法在非日本環境測試轉車行程。

改法：
- `components/TripApp.tsx`：底部 dock 顯示條件由 `mode !== "idle" || Boolean(target && !journeyTicket && !transferOn)` 改為 `mode !== "idle" || Boolean(autoRoute) || Boolean(target && !journeyTicket && !transferOn)`。套用轉車路線（`autoRoute` 有值）後，dock 保留「開始提醒＋播放示範」，不再被轉車面板遮走。

驗收（本機，Chromium 420×900，hasTouch）：
- `npx tsc --noEmit` 通過；`npm test -- --run` 24 檔 238 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- Playwright 流程：博多→松山 → 轉車面板 → 套用第 1 條路線。套用前 dock 0 個；套用後 dock 1 個，文字「開始提醒／播放示範」。按「播放示範」後顯示「示範播放」、`data-train-source="demo"`，可逐段繼續、可停止；停止後 dock 回復「開始提醒＋播放示範」。
- 截圖：`v26-transfer-demo.png`。

驗收（正式站，Chromium 420×900，hasTouch）：
- 同一流程於 `https://japan-train-reminder.pages.dev/` 重跑：套用前 DOCK 0、套用後 DOCK 1；「播放示範」1 個；播放後 SOURCE `demo`、「停止提醒」1 個；停止後示範掣回復。
- `/hk/`：HTTP 200，標題「港鐵終點提醒」，MD5 `e89a692518f9f24d5ed280460e656ec9` 未變。
- 截圖：`v26-prod-transfer-demo.png`。

部署：
- 以 `out/` 完整 81 檔 manifest 發 `assets-upload-session`，回 3 個 bucket、4 個待上載 hash：`/index.txt` `2499ae7c7e2bf4eb6a39c75e827218ae`（3824）、page chunk `d6f93e05f6e7c3508b21027318b27146`（137203）、`/index.html` `4569dceeeb09a892b6d0d55ec8e405ce`（6794）、`/404.html` `086f4c7e4529683cfbcd8e352dd1d49d`（7335）；上載後最後一個 bucket 回完成 jwt。
- 建立 Workers version 27 `a20cf0dc-a340-4516-bba9-fe3e3efa3401`，deployment `e46dee42-979c-4a3e-8343-7c00a5c852e6`，100%。
- 正式站以瀏覽器 UA 加 `-L` 核對：`/` `4569dceeeb09a892b6d0d55ec8e405ce`、`/index.txt` `2499ae7c7e2bf4eb6a39c75e827218ae`、`/404.html` `086f4c7e4529683cfbcd8e352dd1d49d`、page chunk `d6f93e05f6e7c3508b21027318b27146`、CSS `6810ec62e9d4526c64ac178fb0b55e91`（33119）、`/hk/` `e89a692518f9f24d5ed280460e656ec9`（77515）、`/route-map/map-picker.js` `31cdae403aef522a155036947917b97c`（20025），全部 HTTP 200 且 MD5 吻合。
- 回滾點：version 26 `8b257bd5-a7c1-4f22-b795-460171f9a105`（deployment `09ee465c-0dae-4299-9f5e-b4a5929be54d`，功能 v25）、version 25 `01a6bb0c-c233-4328-851d-4dbb7fba9275`（deployment `5b6bb5f9-66a2-4a5e-9422-b05e381e1211`，功能 v24）、version 24 `44e9f7de-0efd-4ca6-b854-9f00f5b79e7f`（deployment `f071429e-2711-4b05-a645-c209728ddb13`，功能 v23）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 「播放示範」只模擬列車位置，不會替代實際 GPS；轉車行程示範會按段播放，示範中仍可停止或取消轉車。
- 轉乘仍只認同名站、別名轉車站或 800 米內步行轉乘；3 次轉車可能包含長距離步行或同名不同站，實際乘車前要核對路線圖。

## 2026-12-06 轉車路線圖全畫面（功能 v27，Workers version 28）

使用者指出轉車路線圖有時太細，要求在地圖旁邊加「全畫面」掣，用完可以縮細；並要求全畫面底部保留「起點」及「落車點」兩個掣。

改法：
- `components/AutoRouteDiagram.tsx`：新增 `expanded` 狀態及「全畫面／縮細」掣（`data-auto-route-fullscreen`）。全畫面時路線圖以 `position: fixed; inset: 0` 覆蓋整個視窗，路線圖視口自動佔滿剩餘高度，預設縮放 100%，可繼續雙指縮放、拖動及按「全覽」。按「縮細」或鍵盤 Escape 返回原本位置，並恢復放大前的縮放比例；全畫面期間鎖定頁面背景捲動。
- 全畫面底部新增「起點 · 站名」及「落車點 · 站名」兩個掣（`data-auto-route-fullscreen-action`）。按起點會開啟地圖「揀上車站」，按落車點會開啟「在地圖揀站」，並保留原本起點作固定參考。兩個掣只在全畫面顯示，正常版面不重複。
- `components/TripApp.tsx`：推薦路線及已套用路線兩處 `AutoRouteDiagram` 都傳入 `onChangeOrigin`／`onChangeDestination`，接上現有 `openMap` 流程。
- `app/globals.css`：新增 `.auto-route-fullscreen`、`.auto-route-diagram.is-expanded`、`.auto-route-fullscreen-actions` 樣式；底部兩個掣使用等寬兩欄，站名過長時以省略號顯示。

驗收（本機，Chromium，hasTouch）：
- `npx tsc --noEmit` 通過；`npm test -- --run` 24 檔 238 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 420×900：博多→松山轉 3 次，套用路線後按「全畫面」，路線圖邊界 `{x:0,y:0,width:420,height:900}`、縮放 100%、底部「起點 · 博多」「落車點 · 松山」均在畫面內；按「縮細」返回原版面，底部兩個掣隱藏；再按「落車點」可開啟地圖對話框。
- 360×800：工具列 `scrollWidth === clientWidth`（336），無橫向溢出；底部兩個掣仍完整顯示。390×844 按 Escape 可縮細，頁面沒有被關閉。
- 截圖：`v27-fullscreen.png`、`v27-fullscreen-360.png`、`v27-fullscreen-final.png`。

驗收（正式站，Chromium 420×900，hasTouch）：
- 同一博多→松山流程：按「全畫面」後路線圖覆蓋 420×900、底部兩個掣顯示；按「縮細」回復；再按「落車點 · 松山」開啟地圖對話框，標題「在地圖揀站」。
- `/hk/`：HTTP 200，標題「港鐵終點提醒」，MD5 `e89a692518f9f24d5ed280460e656ec9` 未變。
- 截圖：`v27-prod-fullscreen.png`、`v27-prod-fullscreen-destination.png`。

部署：
- 以 `out/` 完整 81 檔 manifest 發 `assets-upload-session`，回 3 個 bucket、5 個待上載 hash：`/index.txt` `5c90eb92a7ec86b5492281731833b1f6`（3824）、CSS `/_next/static/css/93df862a607e8729.css` `e91f1af1751ce3efa8a44b1c300a24d1`（34195）、`/index.html` `a9ae41218a2d4cc3752fe87959df94c5`（6794）、page chunk `/_next/static/chunks/app/page-761fd325e7d32df9.js` `78887995fb1ecfcb356cda32e411de5f`（138610）、`/404.html` `d3ded74b48bab0c9e2ac238a7401a333`（7335）；上載後最後一個 bucket 回完成 jwt。
- 建立 Workers version 28 `d7de0182-ce25-46b3-bca1-6ccf29061f45`，deployment `2d0454d4-b270-4cf6-8a14-c75e4e71ddc2`，100%。
- 正式站以瀏覽器 UA 加 `-L` 核對：`/` `a9ae41218a2d4cc3752fe87959df94c5`、`/index.txt` `5c90eb92a7ec86b5492281731833b1f6`、`/404.html` `d3ded74b48bab0c9e2ac238a7401a333`、page chunk `78887995fb1ecfcb356cda32e411de5f`、CSS `e91f1af1751ce3efa8a44b1c300a24d1`、`/hk/` `e89a692518f9f24d5ed280460e656ec9`、`/route-map/map-picker.js` `31cdae403aef522a155036947917b97c`，全部 HTTP 200 且 MD5 吻合。
- 回滾點：version 27 `a20cf0dc-a340-4516-bba9-fe3e3efa3401`（deployment `e46dee42-979c-4a3e-8343-7c00a5c852e6`，功能 v26）、version 26 `8b257bd5-a7c1-4f22-b795-460171f9a105`（deployment `09ee465c-0dae-4299-9f5e-b4a5929be54d`，功能 v25）、version 25 `01a6bb0c-c233-4328-851d-4dbb7fba9275`（deployment `5b6bb5f9-66a2-4a5e-9422-b05e381e1211`，功能 v24）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 全畫面是頁內覆蓋整個瀏覽器視窗，不是瀏覽器原生 Fullscreen API；手機瀏覽器的網址欄仍可能佔用部分高度。按「縮細」或 Escape 返回。
- 全畫面底部的起點／落車點掣會開啟地圖重新揀站；重新揀站會依現有流程清除已套用轉車路線，需要再按「要轉線」重新計算。
- 全畫面路線圖仍是示意圖，不是地理比例；放大後要拖動查看其餘站。

## 2026-12-06 地圖揀站全畫面（功能 v28，Workers version 29）

使用者要求「地圖也要全畫面」：站點地圖（Leaflet 揀站地圖）亦要有全畫面掣，全畫面時底部兩個「設為起站／選為落車站」動作要保留。

改法：
- `components/StationMapPicker.tsx`：標題列新增「全畫面／縮細」掣（`data-station-map-fullscreen`）。全畫面時 dialog 鋪滿整個瀏覽器視窗，標題列改為右上角浮動按鈕，iframe 地圖填滿其餘空間；再按「縮細」或 Escape 回復原本對話框。Escape 在全畫面時只縮細，不會直接關閉地圖；在正常模式才關閉。
- 新增 parent ↔ iframe 的 `jtr-map-fullscreen` 訊息：iframe 載入完成時會同步目前模式；全畫面時 iframe 的 `body` 加上 `map-fullscreen`。
- `public/route-map/map-picker.js`：接收全畫面訊息，切換 `body.map-fullscreen`，並在工具列隱藏後呼叫 Leaflet `invalidateSize()` 兩次（下一個 frame 及 80ms 後），避免地圖尺寸錯誤。iframe 內按 Escape 會先退出全畫面並通知 parent，不會直接關閉。
- `public/route-map/map-picker.css`：全畫面時隱藏上方 `.tools`（搜尋、城市、沿線選站工具）及 `.map-more`，保留底部 `.selection`、選中站名、落車線選擇及 `.pick-actions` 兩個掣。
- `app/globals.css`：新增 `.station-map-dialog.is-expanded`、浮動標題列、按鈕白底陰影等樣式。

驗收（本機，Chromium，hasTouch）：
- `npx tsc --noEmit` 通過；`npm test -- --run` 24 檔 238 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 420×900：地圖對話框由 `{x:4,y:4,width:412,height:892}` 變為 `{x:0,y:0,width:420,height:900}`；地圖由 410×596 變為 420×809；`.tools` 為 `display:none`；底部 `.pick-actions` 仍為 `display:flex`，兩個掣位於 y=849、各 189×42，完整可見。
- 按「縮細」後 dialog 及 iframe 回復正常，`.tools` 重新顯示；再按「全畫面」後按 Escape，只縮細、對話框仍然開啟。
- 360×800：無橫向溢出（`scrollWidth 360`）；浮動按鈕 130×38，地圖 360×709，底部兩個掣 344×42 完整可見；在 iframe 地圖內按 Escape 亦只縮細，dialog 仍然開啟。
- 截圖：`v28-map-normal.png`、`v28-map-fullscreen.png`、`v28-map-fullscreen-360.png`。

驗收（正式站，Chromium 420×900，hasTouch）：
- 同一流程：全畫面後 dialog 420×900、地圖 420×809、底部兩個掣 396×42 完整顯示；按「縮細」回復；按 Escape 只縮細，dialog 仍然開啟。
- `/hk/`：HTTP 200，標題「港鐵終點提醒」，MD5 `e89a692518f9f24d5ed280460e656ec9` 未變。
- 截圖：`v28-prod-map-fullscreen.png`。

部署：
- 以 `out/` 完整 81 檔 manifest 發 `assets-upload-session`，回 3 個 bucket、7 個待上載 hash：`/index.txt` `5b482ac1f64a8c828423d1f88ca0e0be`（3824）、`/404.html` `233fdf6fe9d6e482203bea1e11b99802`（7335）、page chunk `/_next/static/chunks/app/page-5774ea7533f20339.js` `dc95b1e5d66a69dd510e536372160846`（139436）、`/route-map/map-picker.css` `2d0a3bfb057f495a22acf986c9c9834a`（5443）、`/route-map/map-picker.js` `0c73af95b74650af36e8df52a7007748`（20678）、`/index.html` `e76b244bd56bcb6d598529fff4476529`（6794）、CSS `/_next/static/css/0ca64656f5bf3890.css` `8f6e47d570ceac48d255eafc25047d83`（34988）；上載後最後一個 bucket 回完成 jwt。
- 建立 Workers version 29 `e3259dc2-a056-40ad-ada6-831fe3f631c2`，deployment `9fa9593f-07fc-40e7-8b8e-cfa0abbef9b3`，100%。
- 正式站以瀏覽器 UA 加 `-L` 核對：`/` `e76b244bd56bcb6d598529fff4476529`、`/index.txt` `5b482ac1f64a8c828423d1f88ca0e0be`、`/404.html` `233fdf6fe9d6e482203bea1e11b99802`、page chunk `dc95b1e5d66a69dd510e536372160846`、CSS `8f6e47d570ceac48d255eafc25047d83`、`/route-map/map-picker.js` `0c73af95b74650af36e8df52a7007748`、`/route-map/map-picker.css` `2d0a3bfb057f495a22acf986c9c9834a`、`/hk/` `e89a692518f9f24d5ed280460e656ec9`，全部 HTTP 200 且 MD5 吻合。
- 回滾點：version 28 `d7de0182-ce25-46b3-bca1-6ccf29061f45`（deployment `2d0454d4-b270-4cf6-8a14-c75e4e71ddc2`，功能 v27）、version 27 `a20cf0dc-a340-4516-bba9-fe3e3efa3401`（deployment `e46dee42-979c-4a3e-8343-7c00a5c852e6`，功能 v26）、version 26 `8b257bd5-a7c1-4f22-b795-460171f9a105`（deployment `09ee465c-0dae-4299-9f5e-b4a5929be54d`，功能 v25）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- 全畫面是頁內覆蓋整個瀏覽器視窗，不是瀏覽器原生 Fullscreen API；手機瀏覽器的網址欄仍可能佔用部分高度。
- 全畫面時上方搜尋、城市及沿線選站工具會收起；要搜尋站名可先按「縮細」返回，或直接在地圖拖動、放大揀站。底部「設為起站／選為落車站」兩個掣一直保留。
- 地圖仍然使用 Leaflet + OpenStreetMap；Google Maps 尚未接入。Google Maps JavaScript API 需要 API key、啟用 billing 及按用量收費，亦要改寫現有 Leaflet marker／cluster／點擊選站層；未取得 key 前不會直接替換。

## 2026-12-06 地圖站名避重疊＋實際路軌（功能 v29，Workers version 30–33）

使用者投訴地圖站名全部疊住、站與站之間冇按實際路軌連接，之前更用直線連站。這次改為：站名按縮放分層並避開重疊；路軌只畫資料內原始 vertices，不再用站與站直線；揀起站或落車線後，對應路軌轉橙色高亮。

改法：
- `public/route-map/map-picker.js`：
  - 站名只在 zoom ≥ 13 顯示；揀中站／起站永遠顯示。先用估算框避重疊，再在全部 marker 建立後用 `getBoundingClientRect()` 做一次實測碰撞檢查，重疊的後備站名設 `display:none`，圓點仍可點、hover 仍有 tooltip。
  - 路軌用 `data.tracks` 的原始 vertices；每條軌加 7px 白底 casing＋4px 綠線（`#0f766e`），`trackLayer` 放在 `markerLayer` 下面。起站線、沿線、落車線對應軌道轉 5px 橙色（`#c2410c`）。
  - 修正 `tracks.push` 漏存 `id` 的 bug；之前 `track.id` 全部是 `undefined`，所以揀起站後路軌不會轉橙色。`destination-line-chooser` 改變時即時 `renderTracks()`，落車線高亮不再等下一次重繪。
- `public/route-map/index.html`、`map-picker.css`：地圖底部加 `.map-legend`「綠線＝實際路軌 · 站名會自動避開重疊，放大可逐個睇」。

驗收（本機，Chromium 420×900，hasTouch）：
- `npx tsc --noEmit` 通過；`npm test -- --run` 24 檔 238 項全過；`JTR_EXPORT=1 npm run build` 成功，`out/` 81 檔。
- 東京 zoom 13：116 個站點、63 個站名元素、60 個實際可見站名、0 個重疊、0 個 cluster；canvas 綠色路軌像素 11229。
- 揀京成上野為起站：京成電鉄・本線 42 站，橙色高亮像素 499；再揀上野並改落車線為東京地下鉄 3 號線銀座線，橙色高亮像素 1882，狀態文字即時更新。
- 全畫面：dialog `{x:0,y:0,width:420,height:900}`，與 viewport 相同；地圖及底部兩個掣仍完整。
- 截圖：`v29-prod-map-clean.png`、`v29-prod-origin-highlight.png`、`v29-prod-destline-highlight.png`、`v29-prod-map-fullscreen.png`。

正式部署（Cloudflare Workers 靜態資產）：
- version 30 `c9ca9e6b-9234-4a12-9dd7-991f4c5594ae`，deployment `2338e119-309a-4436-bd2c-e76a6b1dc979`，100%（站名避重疊＋路軌 casing；此時仍有 track id 漏存 bug）。
- version 31 `4ac8fc9e-ade9-4e40-a986-d6c4cbdf4418`，deployment `289f9c70-8a48-48b9-b26a-8a99ad117d40`，100%（補 `track.id`，起站線可轉橙色）。
- version 32 `603b1051-9fe5-48e0-b0be-a466fb8983ec`，deployment `4aea7ae8-9a81-4a2c-afb0-19cf7f3c042b`，100%（實測站名碰撞，0 重疊）。
- version 33 `6bdbc003-9a17-416b-b874-47e1b7f68d7b`，deployment `ffc00209-a122-43c5-9706-a4245289e6f8`，100%（切換落車線即時高亮）。

正式站核對（瀏覽器 UA＋`-L`＋cache-bust）：
- `/` `d1fbb7c6ad006db7f82a345794743c03`、`/index.txt` `69bcd13e73c225dedbcfb69844fe7ea5`、`/404.html` `0632b75d3b8b459bab080945594802d5`、`/route-map/map-picker.js` `4797167a8b0731c57b3d177097d6bf5a`、`/route-map/index.html` `d49818c5bce33c80213ea77fe4fb7a51`、`/route-map/map-picker.css` `7533a367f91151f11db0ea5fafcaf6c8`、`/hk/` `e89a692518f9f24d5ed280460e656ec9`，全部 HTTP 200 且 MD5 吻合；`/hk/` 未變。
- 正式站 Playwright：60 個可見站名、0 重疊、0 cluster、綠色路軌像素 11229；起站橙色 499；落車線橙色 1882；全畫面 420×900。

回滾點：version 32 `603b1051-9fe5-48e0-b0be-a466fb8983ec`（deployment `4aea7ae8-9a81-4a2c-afb0-19cf7f3c042b`，功能 v29 零重疊）、version 31 `4ac8fc9e-ade9-4e40-a986-d6c4cbdf4418`（deployment `289f9c70-8a48-48b9-b26a-8a99ad117d40`，功能 v29 起站高亮）、version 30 `c9ca9e6b-9234-4a12-9dd7-991f4c5594ae`（deployment `2338e119-309a-4436-bd2c-e76a6b1dc979`，功能 v29 初版）、version 29 `e3259dc2-a056-40ad-ada6-831fe3f631c2`（deployment `9fa9593f-07fc-40e7-8b8e-cfa0abbef9b3`，功能 v28）。Pages canonical `513147b1-a030-442e-9fa7-aa009fcbe5e4` 未改，`_worker.js` 代理未改，完整 Direct Upload 回滾點 `6970cb55-37c2-46ba-b524-63d70c31984b` 保留。

已知限制：
- `/data/lines.json` 812 條線中，767 條有原始路軌 vertices；其餘 45 條只有站座標（`鉄道駅LOD`），刻意不畫，避免再次出現假直線。這些線仍可用於選站及轉乘，但地圖上不會有路軌。
- 站名以東京 dense 區實測 0 重疊；其他城市或更密集區域仍可能因字寬差異而少數站名隱藏，放大後會逐個出現。
- 地圖仍用 Leaflet＋OpenStreetMap；Google Maps 尚未接入。Google Maps JavaScript API 需要 API key、啟用 billing 及按用量收費，亦要改寫現有 marker／cluster／點擊選站層；未取得 key 前不會直接替換。可考慮日本國土地理院（GSI）免費免 key 底圖作替代，待使用者決定。
