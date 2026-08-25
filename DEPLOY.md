# 把貪吃蛇多人版部署到網路上（不需要開著自己的電腦）

這份教學全程用**網頁操作**，不需要裝 git、不需要打指令，跟著截圖描述一步一步點就好。
完成後你會得到一個網址，例如 `https://snake-multiplayer.onrender.com`，
任何人在手機瀏覽器打開這個網址，就能直接玩，不需要跟你同一個 Wi-Fi，也不需要你電腦開著。

全程分兩大段：**A. 把程式碼放到 GitHub**、**B. 讓 Render 幫你把它跑起來**。

---

## A. 把程式碼放到 GitHub

### A1. 註冊 GitHub 帳號（如果還沒有）
前往 https://github.com/signup，用 Email 註冊，全程免費。

### A2. 建立一個新的 Repository
1. 登入後，右上角點 **+** → **New repository**
2. Repository name 填：`snake-multiplayer`
3. 選 **Public**（Render 免費方案要抓 Public 的репозиторий 比較單純）
4. **不要**勾選「Add a README file」（我們等一下會直接上傳整包檔案，勾了反而會卡）
5. 點下面綠色的 **Create repository**

### A3. 上傳檔案
1. 建立完成後的頁面，會看到一段「…or push an existing repository」的說明，往上找到藍色連結
   **「uploading an existing file」**，點下去
2. 把你電腦上**先解壓縮好**的 `multiplayer` 資料夾**整個資料夾**直接拖曳到瀏覽器的上傳區塊
   （現代瀏覽器拖資料夾進去，會自動保留裡面 `client/`、`server/` 的資料夾結構，不用擔心）
3. 拖完後，畫面下方會列出所有偵測到的檔案，確認有看到：
   - `multiplayer/client/index.html`
   - `multiplayer/server/server.js`
   - `multiplayer/server/package.json`
   - `multiplayer/render.yaml`
4. 往下滑，點綠色的 **Commit changes**

完成後，這個 repo 網址列應該長得像：`https://github.com/你的帳號/snake-multiplayer`

---

## B. 用 Render 部署上線

### B1. 註冊 Render 帳號
前往 https://render.com → 右上角 **Get Started**，選 **「Sign up with GitHub」**
（用 GitHub 登入最方便，等一下才能直接選到你剛剛建立的 repo）

### B2. 新增 Web Service
1. 登入後的 Dashboard，點右上角 **New +** → **Web Service**
2. 如果第一次使用，會要你「Connect a GitHub account」，照畫面指示授權即可
3. 授權完成後，應該會看到你的 `snake-multiplayer` repo 出現在清單裡，點旁邊的 **Connect**

### B3. 填寫設定
Render 如果偵測到我幫你準備好的 `render.yaml`，大部分欄位會**自動幫你填好**；
如果沒有自動偵測到，麻煩手動確認／填入以下內容：

| 欄位 | 填入內容 |
| --- | --- |
| Name | `snake-multiplayer`（或你喜歡的名字，會出現在網址裡） |
| Region | 選離你或玩家最近的（例如 Singapore） |
| Branch | `main` |
| Root Directory | `multiplayer/server` |
| Runtime | `Node` |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Instance Type | **Free** |

### B4. 部署
1. 確認上面設定都對之後，點最下面的 **Create Web Service**
2. Render 會開始自動建置（畫面會跑出一堆安裝套件的 log），第一次大概要等 **2～5 分鐘**
3. 看到狀態變成綠色的 **Live**，畫面上方會顯示你的網址，長得像：
   `https://snake-multiplayer-xxxx.onrender.com`

### B5. 測試
1. 點開那個網址（手機、電腦都可以），確認遊戲首頁有跑出來
2. 手機不用連你家 Wi-Fi，用行動網路（4G/5G）直接打開網址測試，確認也能玩
3. 把這個網址傳給朋友，兩邊同時連進去，確認能互相看到彼此

---

## 之後要更新遊戲內容怎麼辦？

1. 到 GitHub 那個 repo 頁面，找到要修改的檔案（例如 `multiplayer/client/index.html`）
2. 點右上角鉛筆圖示直接在網頁上編輯，或是刪掉重新上傳新版本
3. 存檔（Commit changes）之後，**Render 會自動偵測到更新並重新部署**，不需要手動再按一次

---

## 幾個要注意的地方

- **免費方案會「睡著」**：Render 免費方案的服務，如果 **15 分鐘沒有人連線**就會自動休眠。
  睡著後第一個打開網址的人，需要等大概 **30～60 秒**喚醒，之後就正常了。這是免費方案正常的行為，
  不是壞掉。如果不想要有這個等待，Render 有付費方案可以讓服務永遠保持醒著。
- **重新部署會重置房間**：伺服器重啟（例如你更新程式碼、或睡著後被喚醒）時，
  現有房間裡的玩家、分數都會清空重新開始，這是目前 in-memory 儲存的正常行為。
- 如果 B4 部署失敗，最常見原因是 **Root Directory 沒填對** 或 **上傳到 GitHub 時資料夾結構跑掉**，
  回頭檢查 GitHub repo 裡的檔案路徑是不是跟上面表格列的一致就好。
