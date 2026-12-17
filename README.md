# 🧩 Cube Quest Kids 方塊大冒險

給 6–9 歲小朋友的魔術方塊學習 web app：用攝影機掃描手上的 3x3 方塊，再跟著 3D 動畫一步一步轉。

A 3x3 puzzle cube helper for kids: scan your cube with the camera, then follow animated turn-by-turn guidance. Traditional Chinese (with zhuyin) and English.

- **快速解 / Quick solve** — 23 步以內轉回原狀
- **闖關學習 / Levels** — 層先法七關
- 沒有相機或沒有方塊也能用：手動塗色，或玩示範
- 照片只在裝置上處理；沒有帳號、沒有追蹤

## 開發 / Development

純靜態網頁，不需要 build，也沒有第三方套件。

```bash
python3 -m http.server 8000   # http://localhost:8000
node --test test/*.test.js
```

相機只能在 `localhost` 或 HTTPS 下使用。

| 檔案 | 內容 |
|------|------|
| `js/cube.js` | 方塊模型、轉動、合法性檢查 |
| `js/solver.js` | 兩階段解法器（快速解） |
| `js/lessons.js` | 層先法分關解法 |
| `js/colors.js`、`js/scan.js` | 相機取樣和顏色辨識 |
| `js/view.js` | CSS 3D 方塊和轉動動畫 |
| `js/app.js` | 畫面流程 |

## 已知限制 / Known limits

- 顏色辨識只用模擬資料和假相機測過，還沒用真的方塊和鏡頭實測
- 假設標準配色（白對黃、紅對橘、藍對綠）
- 第 4–7 關只顯示使用的公式，不標示單一目標方塊

See the [PRD](docs/product/cube-quest-kids.md).
