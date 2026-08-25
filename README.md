# 貪吃蛇 —— 線上即時多人版（MVP）

把原本單機版的貪吃蛇，改成類似 Snake.io 的 **server-authoritative 即時多人連線遊戲**。
畫面、蛇造型、選角、搖桿、手機橫向操作手感，全部沿用你原本已經調好的版本，
這次改的是底層的「單機遊戲邏輯」→「多人連線架構」。

## 專案結構

```
multiplayer/
├── client/
│   └── index.html      ← 遊戲畫面（沿用原本的 UI／蛇造型／搖桿），新增連線與多人渲染邏輯
└── server/
    ├── server.js        ← Node.js + Express + Socket.IO，遊戲狀態的唯一權威來源
    ├── package.json
    └── test-simulation.js  ← 不需要連線也能跑的核心邏輯測試（移動／碰撞／食物／路徑取樣）
```

`server.js` 同時用 Express 把 `client/` 資料夾當靜態網站提供出去，所以**不需要另外啟動「前端」**——
啟動伺服器，就等於同時啟動了前端與後端。

---

## 已經幫你做完、並且測試過的部分

因為這個工作環境沒有對外網路，沒辦法在這裡真的 `npm install` 把 Socket.IO 連線跑起來給你看，
但**跟連線無關、純粹是遊戲規則正不正確**的部分，我已經抽出來寫成 `test-simulation.js` 並且實際執行過，
15 項全部通過：

- 連續移動：`position += direction × speed × deltaTime`，不同 FPS（15 vs 25 tick）跑滿 1 秒，位移幾乎一致
- 360° 類比轉向：可以轉到任意角度（例如 60°），不是只有 4 個方向；轉向速率有被限制，不會瞬間甩頭
- 撞世界邊界（連續座標，不是格子）會正確判定死亡
- 吃食物用連續距離判定（食物特意放在非整數座標也能正常判定）
- 玩家對玩家碰撞：頭撞到別人的身體會死；剛起步時不會誤判撞到自己
- 身體路徑取樣：沿著頭部走過的軌跡平滑取樣，節點間距均勻、座標是連續浮點數

我也用 `node --check` 驗證過 `server.js` 跟 `client/index.html` 裡的 JavaScript **語法完全正確**，不會噴錯。

**沒辦法在這裡測試、需要你自己在電腦上跑一次的部分**：真正的 WebSocket 連線、兩個瀏覽器視窗互看得到彼此、
手機連進來——這些需要真的網路環境，麻煩你照著下面步驟跑一次。

---

## 怎麼啟動

### 1. 安裝 Node.js（如果還沒裝）
前往 https://nodejs.org 下載安裝 LTS 版本。

### 2. 安裝伺服器套件
打開終端機：

```bash
cd multiplayer/server
npm install
```

### 3. 啟動伺服器

```bash
npm start
```

看到類似這樣的訊息就是成功了：

```
貪吃蛇多人伺服器已啟動：http://localhost:3000
同一個 Wi-Fi 下的手機，可以用你電腦的區域網路 IP 開啟，例如 http://192.168.x.x:3000
```

### 4. 本機測試（用兩個瀏覽器視窗模擬兩個玩家）

1. 打開瀏覽器，前往 `http://localhost:3000`
2. 再開一個**無痕視窗**（一般視窗會共用同一個 tab 的連線，要用無痕才會是「新玩家」），一樣前往 `http://localhost:3000`
3. 兩邊都輸入名字、選蟲蟲、按右下角 ▶
4. 應該可以在其中一邊的畫面上，看到另一邊那條蛇即時移動

### 5. 手機測試（跟電腦連同一個 Wi-Fi）

1. 確認手機和跑伺服器的這台電腦，連的是**同一個 Wi-Fi**
2. 找到電腦的區域網路 IP：
   - **Mac**：系統設定 → Wi-Fi → 詳細資訊，或終端機打 `ipconfig getifaddr en0`
   - **Windows**：終端機打 `ipconfig`，找「IPv4 位址」
3. 手機瀏覽器輸入：`http://電腦的IP:3000`（例如 `http://192.168.1.23:3000`）
4. 應該可以跟電腦上的瀏覽器分頁互看得到彼此

如果手機連不上，通常是電腦的防火牆擋住了 3000 port，把它放行即可。

---

## 這次做了什麼（對照你的需求逐項說明）

| 你的需求 | 這次的實作 |
| --- | --- |
| 1. Node + Express + Socket.IO，server-authoritative | `server.js`：位置、分數、死亡、食物、碰撞全部伺服器計算 |
| 2. Lobby → 輸入名稱 → 選蟲蟲 → 開始 → 自動加入房間 | 首頁新增名稱輸入框；按 ▶ 才連線並 `join` |
| 房間人數上限、自動開新房間 | `findOrCreateRoom()`，滿 20 人自動開 `room-2`、`room-3`… |
| 3. 玩家資料欄位 | `id/name/x/y/angle/speed/score/length/skin/alive` 都有 |
| 4. 360° 連續移動，不是格子 | client 用 `Math.atan2` 算搖桿角度，`position += dir×speed×dt` |
| 5. Tick rate / 60 FPS / interpolation / client-side prediction | 伺服器 25 tick/s；client 60fps 用 `requestAnimationFrame`；自己用本地預測、別人用內插 |
| 6. path-based 蛇身，只同步頭部＋角度＋長度 | 伺服器只廣播 `x,y,angle,speed,length`，身體由 client 端用 `sampleBody()` 重建 |
| 7. 食物伺服器管理 | `Room.tick()` 統一判定吃食物、加分、加長、換新食物位置 |
| 8. 玩家碰撞、死亡、掉落食物 | 撞到別人身體會死；死亡時依身體長度掉落食物在原地 |
| 9. 5000×5000 世界、攝影機跟隨、viewport culling | `getCamera()` 跟著自己的蛇；畫面外的玩家／食物不繪製 |
| 10. 即時排行榜 Top 10 ＋ 自己名次 | 右上角面板，資料由伺服器算好直接送 |
| 11. 玩家名稱跟著蛇、不擋住頭 | 名字畫在頭部上方 `CELL*1.35` 的位置 |
| 12. Join / Leave 廣播、斷線清除 | `disconnect` 時移除玩家並廣播 `playerLeft` |
| 13. 手機觸控、不能捲動/縮放 | 沿用原本的 `touch-action:none` / `preventDefault` 設定 |
| 15. 防作弊：client 只能傳 input | `socket.on("input", {angle})`，score/death/food 都是伺服器決定 |

## 有意識做的取捨（MVP 階段）

- **自己撞自己的身體不會死**：這是刻意的設計，跟 slither.io／Snake.io 一樣，只有撞到「別人」才會死。
- **client-side prediction 目前是「輕量版」**：自己的蛇完全用本地物理模擬移動（跟單機版一模一樣的手感），
  伺服器位置只用來「校正」——如果本地預測跟伺服器算出來的位置差距超過一定範圍才會被拉回去，
  平常操作完全不會感覺到網路延遲。這對兩三個人的小房間很夠用；如果之後要應付更複雜的作弊情境或更高延遲網路，
  可以再加更精細的 reconciliation（記錄輸入歷史、重播未確認的輸入）。
- **視覺上的死亡延遲**：撞牆或撞到別人時，畫面會等伺服器的 `dead` 事件回來才顯示 Game Over，
  中間可能有一個 tick（約 40ms）+ 網路延遲的些微空檔，是刻意的，確保死亡判定完全以伺服器為準。

## 還沒做、下一步可以加的

- 房間內玩家人數/房號顯示
- 更完整的 client-side prediction reconciliation（輸入重播）
- 正式上線的話，`server.js` 裡的 CORS 設定（目前是 `origin: "*"`，本機測試用，上線建議改白名單）
- 之後要包進 Capacitor App，`client/index.html` 裡的 `io()` 需要改成你實際部署的伺服器網址（例如
  `io("https://your-server.com")`），不能再依賴「跟頁面同一個網址」──這部分等你決定好要把伺服器架在哪裡
  （Render / Railway / 自己的主機都可以）之後，我可以幫你接上去。
