# 議事録ローカル（gijiroku-local）

会議を録音 → 文字起こし → 話者分離 → 議事録編集・出力する Windows デスクトップアプリ。
**外部通信ゼロ。** 音声・テキストとも一切ネットワークへ出さない（CSPで `connect-src 'none'`）。

- 文字起こし: whisper.cpp（ローカル実行）
- 話者分離: sherpa-onnx（pyannote segmentation + 話者埋め込み、ローカル実行）
- 整形: ルールベース＋手動編集（自動要約は非搭載 → 後述 Phase2）

---

## セットアップ

```bash
npm install          # sherpa-onnx-node のネイティブモジュールを含む
npm start            # 開発起動
npm run dist         # インストーラ作成（dist/ に出力）
```

続いて **bin/README.txt** と **models/README.txt** に従い、実行バイナリとモデルを配置する。
アプリの「⚙設定」で bin / models フォルダを指定し、「再チェック」で全項目 ✔ になれば準備完了。

---

## 最初にやること：処理時間の実測

処理時間はPC性能に大きく依存する。**10分程度の音声で1回試し、モデルを決めること。**

1. PC仕様を確認
   - `systeminfo | findstr "システム モデル 合計物理メモリ"`
   - タスクマネージャー → パフォーマンス → GPU欄に NVIDIA があるか
2. 10分の音声を取り込み、`ggml-medium.bin` で処理 → 所要時間を計測
3. 目安
   - 10分音声が 5分以内で終わる → medium で1時間会議も実用（GPU版なら large-v3 も検討）
   - 10分音声に 20分以上かかる → `ggml-small.bin` に落とすか、CUDA版 whisper-cli に変更

---

## 使い方

1. **新規録音**（またはmp3等を**音声ファイル取込**）
2. 録音停止 → 処理画面。**参加人数**を入れると話者分離の精度が上がる（0＝自動判定）
3. 処理完了 → エディタ
   - 左：発言録。テキストは直接編集可。時刻クリックでその位置から音声再生
   - 上部の話者チップに実名を入れると全体に反映（SPEAKER_00 → 田中）
   - 発言行の「決定」「TODO」ボタンで議事録へ転記
   - 右：議事録フォーム（日時・場所・出席者・議題・決定事項・TODO・備考）
   - 話者分離の結果が悪ければ「話者分離やり直し」で人数を変えて再実行（発言テキストは保持）
4. **MD / Word / TXT 出力**。テンプレートは「テンプレ編集」で自由に変更・追加可能

編集内容は自動保存（0.8秒後）。

### テンプレート変数

`{{title}} {{date}} {{time_range}} {{location}} {{attendees}} {{agenda}} {{decisions}} {{todos}} {{notes}} {{transcript}} {{duration}}`

---

## データの保存場所

`%APPDATA%/GijirokuLocal/`

```
meetings/m_xxxx/
  audio-original.wav   録音した生音声
  audio-16k.wav        処理用（16kHzモノラル）
  transcript.json      発言録（話者・時刻・テキスト・話者名）
  minutes.json         議事録データ
  meta.json
templates/*.json       テンプレート
settings.json
```

会議フォルダを丸ごとコピーすれば他PCへ移せる。削除はアプリの「削除」ボタンから。

---

## 既知の制約

- **話者分離は本物の node.exe を bin/ に配置する必要がある。**
  Electron内蔵のNode.jsでは話者分離のネイティブ部品が読み込めない（"External buffers are not allowed"）ため、
  別途 node.exe を配置し、そのプロセスで話者分離のみ実行する設計にしている（bin/README.txt参照）。
- **話者分離の精度は音声品質に強く依存する。** 会議室の遠い音、発言の被りには弱い。
  外付けの会議用マイク（USB全指向性）を卓上中央に置くと大きく改善する。
- **話者ラベルは SPEAKER_00 形式で出る。実名の割当は手動**（上部チップで1回入力すれば全体反映）。
- 目安上限は 60〜90分。それ以上は処理時間・メモリの実測が必要。
- **自動要約は未搭載。** v1は「構造化 + 転記支援」まで。

## Phase2 候補

- Ollama（ローカルLLM）検出時のみ「要約」「決定事項の自動抽出」ボタンを有効化 → ローカル完結を維持したままAI整形
- PDF出力、長時間音声の分割処理

---

## 開発

```bash
npm test    # ロジック層テスト（WAV変換 / 話者マージ / テンプレ / whisper JSONパース / docx出力）
```
