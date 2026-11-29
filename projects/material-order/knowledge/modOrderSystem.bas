# MaterialOrder v11.0.0 タスクY 実装成果物

## 生成ファイル

| ファイル | 役割 |
|---|---|
| MaterialOrder_v11_0_0.xlsx | 発注ブック改修版(HOME C63-C65追加・📝転記エラーシート追加) |
| modInventoryLink.bas | 新規モジュール(在庫ブック連携本体) |
| modOrderSystem.bas | 既存改修(v10.2.3→v11.0.0、ExportPDFAndMail組込) |

## VBE組込手順

### 1. 既存マクロ削除
1. `MaterialOrder_v11_0_0.xlsx` を開く
2. Alt+F11 でVBE起動
3. プロジェクトエクスプローラから既存の以下を**右クリック→解放**:
   - modOrderSystem
   - (他の既存モジュールは触らない)
4. 「エクスポートしますか」→ いいえ

### 2. 新規モジュールインポート
1. VBE で `ファイル→ファイルのインポート`
2. `modOrderSystem.bas` をインポート(v11改修版)
3. 続けて `modInventoryLink.bas` をインポート(新規)

### 3. 📝転記エラー シートのCodeName設定
1. プロジェクトエクスプローラ から「Microsoft Excel Objects」展開
2. `📝転記エラー` シートを選択
3. プロパティウィンドウ(F4) で `(オブジェクト名)` を **shInventoryError** に変更
4. 既存シートのCodeName命名規則(shHome/shHistory/shLog等)に整合

### 4. xlsm保存
- xlsx のままだとVBA保存できない
- `名前を付けて保存` → `Excel マクロ有効ブック(*.xlsm)` 選択
- ファイル名: `MaterialOrder_v11_0_0.xlsm`

### 5. 在庫ブックパス設定(運用初期化)
1. HOMEシートのC63セルを選択
2. 在庫ブック(`MaterialInventory_2026.xlsx`)のフルパスを入力
   - またはVBE実行: `BrowseInventoryPath` でファイル選択ダイアログ起動
3. C64=1(ON)、C65=1(加算) を確認(既定値)

### 6. 接続テスト
- VBE実行: `TestInventoryConnection`
- 「在庫ブック接続OK」が表示されれば成功

### 7. 動作確認(任意)
- TC1〜TC7(引継ぎメモ記載)のシナリオで動作確認

## v11.0.0 主要追加機能

### 新規プロシージャ(modInventoryLink)
- `WriteToInventoryBook` (Public) - 単一レコード転記
- `FinalizeInventoryLink` (Public) - 在庫ブック保存・クローズ
- `TestInventoryConnection` (Public) - 接続テスト
- `BrowseInventoryPath` (Public) - パス選択ダイアログ

### 既存改修(modOrderSystem)
- `APP_VERSION` を "v11.0.0" に更新
- `ExportPDFAndMail_Individual` に転記処理組込
- `ExportPDFAndMail_Batch` に転記処理組込(4工場分順次)
- `TransferTodayToInventory` (Private) 追加 - shToday を読んで一括転記

## 確定仕様(v11.0.0)

### HOME設定セル(v11追加分)
| セル | 内容 | 既定値 |
|---|---|---|
| C63 | 在庫ブックパス | (空) |
| C64 | 連携ON/OFF (1/0) | 1 |
| C65 | 重複時挙動 (1=加算/2=上書き/3=スキップ) | 1 |

### 材料名照合ルール
- 全角スペース → 半角スペース変換後に比較
- 連続スペース → 1個に正規化
- 前後 Trim
- マッピング表のヘルプ行(`【`先頭・`例:`先頭・空白行)はスキップ

### 転記エラーシート列構造
| 列 | 名称 |
|---|---|
| A | 日時 |
| B | 発注材料名 |
| C | 発注工場 |
| D | 発注数量 |
| E | 希望納期 |
| F | エラー種別 |
| G | 詳細メッセージ |
| H | 対処状態 |

## 未実施項目(タスクY後段)
- HOMEシートに「在庫ブックパス選択...」「接続テスト」ボタン配置(SetupButtons改修要)
- SetupGuide_v11_0_0.pdf 更新
- UserGuide_v11_0_0.pdf 更新
- UserGuide_QuickRef_v11_0_0.pdf 更新
