# 字表來源

練習用的三代速成碼與候選順序、以及拆碼圖解用的倉頡全碼，來自兩份 MIT 授權資料。`scripts/build-table.mjs` 把它們收成 `assets/data/table.json`。

## 速成碼與候選順序

- 檔案：`rime-ms-quick/ms_quick.dict.yaml`、`ms_quick.schema.yaml`
- 上游：https://github.com/philipposkhos/rime-ms-quick
- 授權：MIT（見同目錄 `LICENSE`）
- 內容：依 Windows 10「傳統速成」固定排位錄入，含香港增補字符集。候選維持原檔順序，數字鍵位置才對得上微軟速成。

## 倉頡全碼（只用於拆碼說明）

- 檔案：`cangjie3-plus/cj3-special.txt`
- 上游：https://github.com/Arthurmcarthur/Cangjie3-Plus
- 授權：MIT（見同目錄 `LICENSE`）
- 用法：僅在全碼的首碼與尾碼等於要教的速成碼時才採用，並取其中較長、且不以難（X）開頭的一組，以便標出被略過的中間碼。對不上的字，拆碼圖只顯示速成的首尾字根。

重新產生字表：

```bash
node scripts/build-table.mjs
```
