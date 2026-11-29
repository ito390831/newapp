# MaterialOrder GAS (実装#5)

Doc3 4章に基づく GAS。`DB_MaterialOrder` スプレッドシートの**コンテナバインド**スクリプトとして配置する。

## 構成
| ファイル | 内容 |
|---|---|
| Config.gs | TBL/STATUS定数、M_Config読取(5分キャッシュ) |
| Db.gs | シート読書き共通、`nextOrderId` 採番(Lock付) |
| Util.gs | normalizeName / 営業日計算 / 日付 |
| Log.gs | L_Audit / L_Error / L_SendLog |
| Mail.gs | 発注書メール、通知 |
| Order.gs | `sendOrder` `resendOrder` `buildPdf` `registerPendingArrival` |
| Triggers.gs | 時間トリガー(#7以降で有効化) |

## セットアップ
1. DB_MaterialOrder を開く → 拡張機能 → Apps Script(システム用アカウントで)
2. `clasp login` → プロジェクト設定からスクリプトIDを取得 → `.clasp.json` 作成(example参照) → `clasp push`
   - 手動なら src/*.gs を同名ファイルで貼付、`appsscript.json` は「プロジェクトの設定→マニフェストを表示」で置換
3. Drive に `TPL_発注書`(Googleドキュメント)を作成。差込タグ:
   - ヘッダ: `{{SENDER_COMPANY}} {{TO_DEPT}} {{ORDER_ID}} {{DATE}} {{FACTORY}} {{WEEK_START}} {{CREATED_BY}}`
   - 表(1行目=見出し、2行目=テンプレ行): `{{L_NO}} {{L_NAME}} {{L_CAT}} {{L_LOC}} {{L_DATE}} {{L_QTY}} {{L_UNIT}} {{L_NOTE}}`
   - フッタ: `{{LINE_COUNT}} {{TOTAL_QTY}}`
   - レイアウトは Excel v11「📤当日出力」を参考に。テンプレ行は必ず**表の中**に置く
4. M_Config を設定: `PDF_TEMPLATE_ID`(DocsのID) `PDF_FOLDER_ID`(PDF保存フォルダID) `MAIL_TO` `SENDER_COMPANY`。任意: `APPSHEET_RECEIVE_URL`(受領画面のディープリンク)
5. 初回実行で権限承認(Sheets/Docs/Drive/Gmail)

## テスト手順(実環境)
| # | 手順 | 期待 |
|---|---|---|
| T11 | AppSheetで下書き発注+明細2件作成 → 送信Action(status=送信済) → そのUNIQUEIDを スクリプトプロパティ `TEST_ORDER_ID` に設定 → `TEST_buildPdfOnly` | PDF/yyyy/MM に `<id>.pdf`。明細2行が表に展開、テンプレ行は消えている |
| T12 | `TEST_sendOrder` | order_id が `ORD-YYYYMMDD-AB-001` に変わる(Header・Line両方)。pdf_url/gmail_message_id セット。MAIL_TO に添付付きメール到着。L_SendLog OK。T_StockTxn に入荷予定2行 |
| T13 | `TEST_sendOrder` を同IDで再実行 | 「送信済スキップ」ログ。メール二重送信なし |
| T14 | PDF_TEMPLATE_ID を空にして T12 | 送信されず L_Error に記録、sent_by 宛に失敗通知メール |
| T15 | `resendOrder('ORD-...')` を実行 | 件名【再送】、同PDF添付、L_SendLog 2行目 |
| T16 | Bot接続後(#6): AppSheet送信Action → 自動でT12相当 | 同上 |

## 既知の制約・注意
- `gmail_message_id` は送信後に「送信済み」検索で取得するベストエフォート。取れない場合 `sent` 固定
- `updated_by` はGAS経由の更新では `'GAS'` 固定
- 同一秒に同工場で2件送信した場合の採番衝突は LockService で防止(10秒待ち)
- `Db.readTable` は全行読込。年間1〜2万行想定では問題なし。10万行超で要見直し(年次アーカイブ#10)
