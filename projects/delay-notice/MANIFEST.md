## 取込情報

| 項目 | 値 |
|---|---|
| claude.ai Project | 遅れ連絡システム |
| 取得元 | src/：稼働中の GAS プロジェクトから clasp で取得／knowledge/：Project メモリ |
| 取得日 | 2026-11-30（clasp 取得日） |
| リポジトリ取込日 | 2026-11-30 |
| 最終確認チャット日 | 2026-09-22 |
| 実稼働環境 | GAS Webアプリ（スプレッドシートにバインド）＋ PAD |

### 取込時の変更（原本との差分）
- `src/`：変更なし（本番と一致させるため、コード内の取引先名・自社名・社員名も原本のまま。ユーザー判断 2026-11-30）
- `knowledge/overview.md`：3・10・28・34・47行目の自社名・工場名・氏名・社内NASパス・取引先名を伏せ字
- `knowledge/ways-of-working.md`：10行目の氏名を伏せ字

### 既知の問題（ユーザー判断で現状維持 2026-11-30）
- `src/appsscript.json`：Webアプリが「実行ユーザー＝デプロイしたユーザー」「アクセス＝匿名を含む全員」。URL を知っていればログインなしで実行できる

---

システム名：遅れ連絡
claude.ai Project名：遅れ連絡システム

作成日：2026-11-30（初版 2026-11-26 を差し替え）

## 1. ファイル一覧

| パス | 行数 | 区分 | 取得元 |
|---|---|---|---|
| src/コード.js | 839（末尾改行なし） | 原本コピー | 稼働中のGASプロジェクトから `clasp clone-script` で取得（2026-11-30 07:35）。GASエディタ上の名前は「コード.gs」。claspの既定設定で拡張子が .js になる |
| src/index.html | 1076 | 原本コピー | 同上 |
| src/appsscript.json | 9 | 原本コピー | 同上（GASのマニフェスト） |
| knowledge/overview.md | 48 | 原本コピー | Projectメモリ overview.md（2026-11-25 更新版） |
| knowledge/ways-of-working.md | 21 | 原本コピー | Projectメモリ ways-of-working.md（2026-09-07 更新版） |

### 初版（2026-11-26）からの変更

- 初版の src/コード.gs（チャットから書き起こした再構成版）を削除し、clasp で取得した原本 src/コード.js に差し替えた
- 照合結果：再構成版と原本の違いは、ファイル末尾の改行の有無だけ。コード本体は一致していた
  → 2026-08-20 チャットの最終版（挽回予定H列対応）が、そのまま本番に反映されていると判断できる
- index.html と appsscript.json を追加（初版では取得できず欠落していた）

### zipに含めていないもの

| ファイル | 理由 |
|---|---|
| .clasp.json | スクリプトIDが書かれているため。作業フォルダ（C:\work\okure-renraku）には残してある |
| .clasprc.json | claspのログイン情報（Googleアカウントへのアクセス権）。絶対に共有・コミットしない |
| 引き継ぎ書・PADフロー定義 | ファイルとして残っていない（初版と同じ） |

## 2. 実稼働環境（種類のみ）

- Google Apps Script（スプレッドシートにバインドされたスクリプト）／Webアプリとしてデプロイ
  - appsscript.json の設定：実行ユーザー＝デプロイしたユーザー、アクセス＝匿名を含む全員
- Google スプレッドシート（シート：送信ログ／設定／未納管理／挽回履歴）
- Google ドライブ（生成Excelの保存フォルダ、一時スプレッドシート）
- Gmail（GmailApp でメール送信）
- Microsoft Outlook（CC宛の受信側）
- Power Automate Desktop＋Windows タスクスケジューラ（添付Excelの自動保存）
- 社内NAS（共有フォルダ、UNCパス）
- HTML配信：GAS HtmlService（index.html）。外部ホスティングなし
- 外部読み込み：Google Fonts（index.html 9行目）

## 3. 機密の可能性がある箇所（値は記載しない）

APIキー・トークン・GASデプロイURL・スクリプトID・スプレッドシートIDの直書き：src内は該当なし（スクリプトIDは .clasp.json のみ。zip対象外）

| ファイル | 行 | 種別 |
|---|---|---|
| src/コード.js | 4 | 取引先名 |
| src/コード.js | 51, 52 | 取引先名 |
| src/コード.js | 307, 327 | メールアドレス（例示用の仮値） |
| src/コード.js | 489 | 自社名・部署名 |
| src/コード.js | 490 | 社員名 |
| src/コード.js | 608, 609 | 取引先名 |
| src/コード.js | 822–824 | GoogleエクスポートURL形式・OAuthトークンの実行時利用（値の直書きはない） |
| src/index.html | 386, 391, 426, 431, 1018, 1019 | 取引先名 |
| knowledge/overview.md | 3, 10 | 自社名 |
| knowledge/overview.md | 10 | ユーザー名 |
| knowledge/ways-of-working.md | 10 | ユーザー名 |
| knowledge/overview.md | 28, 46 | 社内サーバー名・共有パス |
| knowledge/overview.md | 34 | 取引先名 |

## 4. 未確認事項

- 挽回予定H列追加後の本番確認（getOrCreateMininSheet() の単体実行、End-to-Endのテスト送信）が済んだか
- Outlookのフォルダ名を日本語表示に戻す件が解決済みか
- 「無題のプロジェクト」（C:\work\okure-renraku_mudai に退避）が何のコードか
- 2026-09-22 チャットの成果物（入力手順書の構成案、A4プレゼン資料）は、システム本体ではないため収録していない
