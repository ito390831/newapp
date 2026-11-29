## 取込情報

| 項目 | 値 |
|---|---|
| claude.ai Project | 議事録システム |
| 取得元 | 開発機の実ファイル（Desktop\gijiroku-local\gijiroku-local） |
| 取得日 | 2026-11-26（zip 作成日） |
| リポジトリ取込日 | 2026-11-29 |
| 最終確認チャット日 | 2026-07-12 |
| 実稼働環境 | Windows デスクトップアプリ（Electron、NSIS インストーラ） |

---

システム名：議事録
claude.ai Project名：議事録システム

作成日：2026-11-26（第2版：開発機の実ファイルから作成）
内部名称（コード上）：gijiroku-local ／ 製品名：GijirokuLocal（Windows Electronアプリ）
取得元フォルダ：開発機 Desktop\gijiroku-local\gijiroku-local（以下「開発機」）

---

## 0. zip構成とリポジトリ復元方法

指定構成（src/・knowledge/・MANIFEST.md）に加え、リポジトリ直下に置く設定ファイル用に **root/** を追加した（src/ に混ぜると元の構成が崩れるため）。

GitHubリポジトリへの戻し方：

| zip内 | リポジトリ上の位置 |
|---|---|
| src/ | /src/（そのまま） |
| root/ の中身すべて | / 直下（package.json、templates/、test/ など） |
| knowledge/README.md | /README.md |
| knowledge/bin/README.txt | /bin/README.txt |
| knowledge/models/README.txt | /models/README.txt |

---

## 1. ファイル一覧

全ファイル「原本コピー」（開発機の実ファイルをバイト単位でそのままコピー）。再構成は0件。

| パス | 行数 | 区分 | 取得元（開発機パス／最終更新） |
|---|---|---|---|
| src/main/main.js | 49 | 原本コピー | src\main\main.js（2026-07-11） |
| src/main/ipc.js | 369 | 原本コピー | src\main\ipc.js（2026-07-12） |
| src/main/settings.js | 83 | 原本コピー | src\main\settings.js（2026-07-12） |
| src/main/pipeline/wav.js | 139 | 原本コピー | src\main\pipeline\wav.js（2026-07-11） |
| src/main/pipeline/transcribe.js | 60 | 原本コピー | src\main\pipeline\transcribe.js（2026-07-11） |
| src/main/pipeline/diarize.js | 56 | 原本コピー | src\main\pipeline\diarize.js（2026-07-12） |
| src/main/pipeline/diarize-worker.js | 42 | 原本コピー | src\main\pipeline\diarize-worker.js（2026-07-11） |
| src/main/pipeline/merge.js | 50 | 原本コピー | src\main\pipeline\merge.js（2026-07-11） |
| src/main/pipeline/minutes.js | 68 | 原本コピー | src\main\pipeline\minutes.js（2026-07-11） |
| src/main/export/exporters.js | 83 | 原本コピー | src\main\export\exporters.js（2026-07-11） |
| src/preload.js | 41 | 原本コピー | src\preload.js（2026-07-11） |
| src/renderer/index.html | 201 | 原本コピー | src\renderer\index.html（2026-07-12） |
| src/renderer/app.js | 352 | 原本コピー | src\renderer\app.js（2026-07-12） |
| src/renderer/editor.js | 365 | 原本コピー | src\renderer\editor.js（2026-07-11） |
| src/renderer/styles.css | 198 | 原本コピー | src\renderer\styles.css（2026-07-11） |
| src/renderer/recorder-worklet.js | 26 | 原本コピー | src\renderer\recorder-worklet.js（2026-07-11） |
| root/package.json | 20 | 原本コピー | package.json（2026-07-12） |
| root/package-lock.json | 5529 | 原本コピー | package-lock.json（2026-07-12） |
| root/electron-builder.yml | 22 | 原本コピー | electron-builder.yml（2026-07-11） |
| root/.gitignore | 6 | 原本コピー | .gitignore（2026-07-12） |
| root/templates/default.md | 30 | 原本コピー | templates\default.md（2026-07-12） |
| root/test/run-tests.js | 193 | 原本コピー | test\run-tests.js（2026-07-12） |
| knowledge/README.md | 100 | 原本コピー | README.md（2026-07-12） |
| knowledge/bin/README.txt | 42 | 原本コピー | bin\README.txt（2026-07-12） |
| knowledge/models/README.txt | 47 | 原本コピー | models\README.txt（2026-07-12） |
| MANIFEST.md | — | 本書（新規作成） | — |

### 版の採用と根拠
- 採用版：**開発機の実ファイル**。実際にビルド・稼働しているのはこの版だから。
- Projectナレッジ17件（ファイル名と中身がずれて保存されたもの）と照合した結果、該当する17ファイルは**開発機版とバイト単位で完全一致**。版の食い違いはない。
- Projectナレッジに無かった8件（package.json、package-lock.json、electron-builder.yml、.gitignore、templates/default.md、test/run-tests.js、bin/README.txt、models/README.txt）は開発機から補完した。

### 除外したもの（意図的）
- node_modules/、dist/：生成物（.gitignore でも除外指定）
- bin/ と models/ の中身（README.txt 以外）：実行ファイル・モデル。計約1.7GB。.gitignore で除外指定
- 外側フォルダ Desktop\gijiroku-local\package-lock.json（93バイト）：過去の誤操作で生成された空ファイル（2026-07-12チャットで確認済み）

---

## 2. 実稼働環境（種類のみ）

- Windows デスクトップアプリ（Electron）。electron-builder の NSIS インストーラで配布（ユーザー単位インストールで稼働中）
- 外部配信・クラウド：なし（GAS・スプレッドシート・Web配信先は不使用。CSP `connect-src 'none'`）
- データ保存先：ローカル `%APPDATA%` 配下（会議音声・発言録・議事録・テンプレート・設定JSON）
- 外部実行ファイル（手動配置）：whisper.cpp 実行ファイル一式、Node.js 実行ファイル、ffmpeg（任意）
- モデル（手動配置）：whisper ggml モデル、sherpa-onnx 話者分離モデル2種
- npm依存：docx、sherpa-onnx-node、electron、electron-builder（root/package.json）

---

## 3. 機密の可能性がある箇所（ファイル名・行番号のみ）

- APIキー／トークン／パスワード／GASデプロイURL／スクリプトID／スプレッドシートID：**該当なし**（全ファイル検索済み。package-lock.json の参照先は公開npmレジストリのみ、認証トークンなし）
- 人名様の文字列（一般的な姓の例示。実在社員かは未確認）
  - src/renderer/index.html：118行
  - knowledge/README.md：45行
  - root/test/run-tests.js：102〜104、127、129、132、136、139、166、167、169行
- 取引先名：該当なし（root/test/run-tests.js に「客先」という一般語のみ：129、136、167行）
- 参考（機密値ではない）：外部モデル名の定数 → src/main/settings.js：7〜8行

---

## 4. 未確認事項・注意

- 🟡 **electron-builder.yml に、2026-07-12チャットで案内した nsis 追記（perMachine:false／デスクトップ・スタートメニューのショートカット作成）が入っていない。**
  ビルド時の実効設定（dist\builder-effective-config.yaml、2026-07-12 23:26）にも無いので、配布中のインストーラもこの設定なしでビルドされている。
  実害は小さい見込み【高確度】：既定値でもユーザー単位インストールが選べ、実際に AppData\Local\Programs に入っている。
  本zipでは原本のまま収録し、修正していない。
- bin/ 内に sherpa-onnx-pyannote-segmentation-3-0 フォルダが残っている（models/ 側にも同じものあり）。誤配置の残骸で動作には影響しない。Git管理外。
- 開発機以外のPC（配布先）で個別に手修正されたファイルがあるかは未確認。
