## 取込情報

| 項目 | 値 |
|---|---|
| claude.ai Project | MaterialOrder システム開発 |
| 取得元 | claude.ai Project の出力ファイル・ナレッジ（詳細は下の「1. ファイル一覧」） |
| 取得日 | 2026-11-29（zip 最終更新日） |
| リポジトリ取込日 | 2026-11-29 |
| 最終確認チャット日 | 2026-09-21 |
| 実稼働環境 | なし（全成果物が実環境未検証） |

### 取込時の変更（原本との差分）
- `knowledge/引き継ぎメモ_MaterialOrder_20260919.txt`：28行目（氏名・所属）を伏せ字に、40行目の氏名を削除。他は原本のまま
- 材料の銘柄名・メーカー名（M_Material.csv 等）は原本のまま収録（ユーザー判断 2026-11-29）

---

システム名：MaterialOrder
claude.ai Project名：MaterialOrder システム開発

作成日：2026-11-26
最終更新日：2026-11-29

# 1. ファイル一覧

| パス | 行数 | 区分 | 取得元 |
|---|---|---|---|
| src/vba/modOrderSystem.bas | 1600 | 原本コピー | アーティファクト（出力ファイル）「MaterialOrder_v11_0_0_fixed.zip」／チャット「モジュール実装状況の確認と依頼内容の整理」(2026-09-18) |
| src/vba/modInventoryLink.bas | 982 | 原本コピー | 同上「MaterialOrder_v11_0_0_fixed.zip」 |
| src/vba/MaterialOrder_v11_0_0.xlsx | 1559 | 原本コピー | Projectファイル「MaterialOrder_v11_0_0.xlsx」(2026-05-29登録) |
| src/vba/README.md | 30 | 新規作成(説明) | 2026-11-26 本チャットで作成。src/vba の各ファイルの説明 |
| src/gas/src/appsscript.json | 13 | 原本コピー | 出力ファイル「MaterialOrder_gas_step5.zip」／チャット(2026-09-18) 実装#5 |
| src/gas/src/Config.gs | 32 | 原本コピー | 同上 step5 |
| src/gas/src/Db.gs | 49 | 原本コピー | 同上 step5 |
| src/gas/src/Util.gs | 26 | 原本コピー | 同上 step5 |
| src/gas/src/Log.gs | 17 | 原本コピー | 同上 step5 |
| src/gas/src/Mail.gs | 36 | 原本コピー | 同上 step5 |
| src/gas/src/Order.gs | 150 | 原本コピー | 同上 step5 |
| src/gas/src/Triggers.gs | 16 | 原本コピー | 出力ファイル「MaterialOrder_step6.zip」／チャット(2026-09-18) 実装#6 |
| src/gas/src/Alert.gs | 20 | 原本コピー | 同上 step6 |
| src/gas/README.md | 42 | 原本コピー | 「MaterialOrder_gas_step5.zip」 |
| src/gas/.clasp.json.example | 1 | 原本コピー | 同上 step5 |
| src/gas/.gitignore | 3 | 原本コピー | 同上 step5 |
| src/migration/migrate_v11_to_sheets.py | 182 | 原本コピー | 出力ファイル「MaterialOrder_migration_step1.zip」／チャット(2026-09-18) 実装#1 |
| src/migration/migration_report.md | 75 | 原本コピー | 同上 step1（スクリプトの実行結果レポート） |
| src/migration/DB_MaterialOrder_init.xlsx | -(Excel、17シート) | 原本コピー | 同上 step1（スクリプトの出力。Sheets取込用） |
| src/migration/csv/*.csv（17ファイル） | 計208 | 原本コピー | 同上 step1（スクリプトの出力。行数内訳：M_Material 119／M_Holiday 36／M_Config 15／M_Category 12／M_Location 9／M_Factory 5／M_User 2／他10ファイルは見出し1行のみ） |
| knowledge/Doc1_構想書_v1.0.docx | -(Word) | 原本コピー（旧版） | 出力ファイル「Doc1 構想書 v1.0」／チャット(2026-09-18)。2026/06/07作成 |
| knowledge/Doc2_要件定義書_v1.0.docx | -(Word) | 原本コピー | 出力ファイル「Doc2 要件定義書 v1.0」／チャット(2026-09-18) |
| knowledge/Doc3_基本設計書_v1.1.docx | -(Word) | 原本コピー | 出力ファイル「Doc3 基本設計書 v1.1」／チャット(2026-09-18) |
| knowledge/Impl3-4_AppSheet構築手順書_v1.0.docx | -(Word) | 原本コピー | 出力ファイル「Impl3 4 AppSheet構築手順書 v1.0」／チャット(2026-09-18) 実装#3/#4 |
| knowledge/Impl6_Bot接続・受領フロー手順書_v1.0.docx | -(Word) | 原本コピー | 「MaterialOrder_step6.zip」／チャット(2026-09-18) 実装#6 |
| knowledge/引き継ぎメモ_MaterialOrder_20260919.txt | 393 | 原本コピー | 出力ファイル「引き継ぎメモ MaterialOrder 20260919」／チャット(2026-09-18) |
| knowledge/modOrderSystem.bas | 95 | 原本コピー | Projectナレッジ「modOrderSystem.bas」(2026-05-29登録)。テキスト取得経由 |
| knowledge/project_custom_instructions.txt | 46 | 原本コピー | Projectナレッジ「project_custom_instructions.txt」(2026-05-29登録)。テキスト取得経由 |

## 補足
- 原本コピーはすべて元ファイルとバイト単位で一致を確認済み（knowledge/ のテキスト2点を除く。4章参照）
- 採用版
  - VBA：NG1〜NG6修正済み（MaterialOrder_v11_0_0_fixed.zip）。根拠＝2026-09-18チャットでのVBA最終出力
  - GAS：実装#6完了時点。step5一式に、step6の Alert.gs（新規）と Triggers.gs（差分適用済み全文）を上書き。step5版の Triggers.gs（12行）は旧版のため未収録
  - 根拠＝このProjectの最新チャット(2026-09-21「引き」)は確認・質疑のみでファイル更新なし。その前のチャット(2026-09-18)の最後の出力が実装#6
  - Doc1：v1.0（旧版）。最新の v2.0 は原本を取得できなかったため、ユーザー判断（2026-11-29）で旧版を収録。詳細は4章
  - Doc3：v1.1（09-18チャットで v1.0 → v1.1 に改訂。counted_qty の実列化を反映した版）
  - 移行一式：step1 zip の構成のまま src/migration/ に格納（スクリプトとその出力データ・レポートを分けずに保持）
- Doc1/Doc2/Doc3/Impl3-4 のファイル名：アップロード時に日本語部分が「_」に化けていたため、元の名前に戻した。Doc1「Doc1_構想書_v1.0.docx」、Doc3「Doc3_基本設計書_v1.1.docx」、Impl3-4「Impl3-4_AppSheet構築手順書_v1.0.docx」は09-18チャットの出力コマンドで元の名前を確認済み【確実】。Doc2 は同じ命名規則と文字数（化けた「_」の数）からの復元【高確度】。中身はバイト一致で無改変
- 引き継ぎメモのファイル名：アップロード時に日本語部分が「_」に化け、末尾に「_2」（ダウンロード時の重複回避の付番と見られる【推測】）が付いていたため、元の名前「引き継ぎメモ_MaterialOrder_20260919.txt」に戻した。元の名前は2026-09-21チャットのアップロード記録で確認済み【確実】。中身はバイト一致で無改変
- 「MaterialOrder_v11_0_0_fixed_1.zip」も添付されたが、中身は取り込み済みの fixed.zip と2ファイルともバイト一致のため重複として除外
- src/vba/MaterialOrder_v11_0_0.xlsx：拡張子はxlsxだが、中身はVBAモジュール「modOrderSystem」修正前版のテキスト(CP932、CRLF)。元の名前のまま格納。説明は src/vba/README.md
- knowledge/modOrderSystem.bas：拡張子は.basだが、中身はVBAコードではなく v11.0.0 成果物メモ(Markdown)
- 以前の版の本zipに入っていた GAS の再構成版（チャットからの書き起こし）は廃止し、原本に差し替えた。再構成版は Util.gs 4行目に1文字の誤り（原本ではエスケープ表記「バックスラッシュ＋u3000」と書かれている箇所を、全角スペースの実文字で書いていた）があった

# 2. 実稼働環境(種類のみ)
- 現時点で実稼働環境なし（全成果物が実環境未検証。2026-09-18チャット時点の記録）
- VBA版(src/vba)：Excelマクロ有効ブック(xlsm)に組み込む想定。連携先＝在庫管理Excelブック（共有フォルダ上）、メール送信＝Outlook。※VBA版は戦略転換(案A)で開発中止済
- GAS版(src/gas)：Google スプレッドシート(DB_MaterialOrder)にコンテナバインドされたApps Script。UI＝AppSheet（Bot「Call a script」で呼出）、PDF＝Googleドキュメントのテンプレート＋Googleドライブ保存、メール＝Gmail。デプロイ管理＝clasp
- AppSheetは2026-09-21時点で、管理コンソール上「契約なし（無料）」と報告あり。Bot「Call a script」が使えない可能性があり、GAS版の動作前提は未確定

# 3. 機密の可能性がある箇所(値は記載しない)
- src/gas/.clasp.json.example：1行目（scriptId欄。現状はプレースホルダ。実ファイル .clasp.json にはスクリプトIDが入るため .gitignore 対象）
- シート保護パスワードの参照（値はコード内になく、HOMEシートのセルに入っている。定数はセル番地のみ）
  - src/vba/modOrderSystem.bas：47行目
  - src/vba/MaterialOrder_v11_0_0.xlsx：53行目
- 移行データ（Excel v11 から抽出した値）
  - src/migration/csv/M_Config.csv：2行目（本社宛先メールアドレス。ドメインはexample.co.jpでダミーの可能性が高い【推測】）、6行目（差出人会社名。サンプル値の可能性が高い【推測】）
  - src/migration/csv/M_User.csv：2行目（メールアドレス欄。プレースホルダ）
  - src/migration/csv/M_Material.csv：2〜119行目（材料名に樹脂メーカー名・商品名を含む。取引先名にあたる可能性）
  - src/migration/csv/M_Category.csv：4行目、10行目（分類名にメーカー名を含む）
  - src/migration/migration_report.md：14行目、20行目、52行目（材料名・分類名にメーカー名を含む）
  - src/migration/DB_MaterialOrder_init.xlsx：シート M_Config・M_User・M_Material・M_Category（上記CSVと同内容）
  - src/migration/migrate_v11_to_sheets.py：145行目（M_User初期値のメールアドレス。プレースホルダ）
- knowledge/引き継ぎメモ_MaterialOrder_20260919.txt
  - 28行目、40行目（社員名・所属）
  - 130行目、133行目（分類名・材料名に樹脂メーカー名を含む）
  - 352行目（システム用アカウントのメールアドレス。ドメインはプレースホルダ）
- 上記以外、APIキー・トークン・GASデプロイURL・スクリプトID・スプレッドシートID・社員名・取引先名の実値は検出なし
  - メール宛先・CC：VBA版はHOMEシートのセル参照、GAS版はM_Configシートから取得（コード内に値なし）
  - PDFテンプレートID・保存フォルダID：M_Configから取得（コード内に値なし）
  - knowledge/Impl6_…docx 内のメールアドレスは AppSheet のシステム送信元アドレス（一般公開のもの）のみ

# 4. 未確認事項
- knowledge/ のテキスト2点（modOrderSystem.bas、project_custom_instructions.txt）はテキスト抽出経由のコピー。元ファイルの文字コード・改行コード・末尾改行の有無は未確認（本zipはUTF-8/LF）
- **Doc1 構想書は最新版（v2.0）が未収録。収録しているのは旧版 v1.0。**
  - v1.0 は「Excel v11 が運用中」という誤った前提で書かれた版。現状（手書き＋FAX）・KPI現状値・削減効果・スケジュール（Phase 0）・リスクが最新の方針と食い違う
  - v2.0 は 2026-09-18 チャットで生成された記録がある（引き継ぎメモ 206〜212行目・293行目に記載）が、同チャットの出力ファイル一覧に見当たらず、原本を取得できなかった（2026-11-29 ユーザー確認）
  - v2.0 の改訂内容は引き継ぎメモ 206〜212行目に要約あり。v2.0 が必要な場合は、引き継ぎメモと Doc2/Doc3 を元に作り直す必要がある
- 未収録：Excelブック本体（MaterialOrder_v11_0_0.xlsx の実ブック）。Projectには登録なし。2026-09-18チャットで別途アップロードされたもの
- project_custom_instructions.txt はExcel/VBA前提のまま。現行方針（AppSheet+GAS）と食い違っている（2026-09-18時点で認識済み・保留）
