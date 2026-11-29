# bin フォルダ 配置手順

このフォルダに実行バイナリを置く。**すべてオフライン動作。外部送信は一切なし。**
※アプリ設定画面の「実行バイナリフォルダ」を、このフォルダに向けること（既定はユーザーデータ配下）。

## 1. whisper-cli.exe（必須）

配布元: https://github.com/ggml-org/whisper.cpp/releases （最新版 v1.9.1 で確認）

Windows x64 用 zip を1つ選ぶ:

| PC | ダウンロードする zip | 目安 |
|---|---|---|
| NVIDIA GPU あり | `whisper-cublas-*-bin-x64.zip`（CUDA版） | 1時間音声 → 数分 |
| GPU なし（CPUのみ） | `whisper-blas-bin-x64.zip`（BLAS版） | 1時間音声 → 30分〜2時間（medium） |
| 上記で動かない場合 | `whisper-bin-x64.zip`（素のCPU版） | 最も遅い |

zip を展開し、**中身のファイルすべて（whisper-cli.exe と同梱の .dll 群）** をこのフォルダにコピーする。
※ dll を入れ忘れると起動時にエラーになる。

CUDA版を使う場合、NVIDIAドライバが最新であること。

## 2. node.exe（必須／話者分離に使用）

配布元: https://nodejs.org/ja/download （「LTS」の Windows Installer (.msi) ではなく、下記のいずれかを使う）
- 推奨: https://nodejs.org/dist/latest-v20.x/ から `node-v20.xx.x-win-x64.zip` を取得
- zipを展開し、中の **node.exe だけ** をこのフォルダにコピー（node_modules等は不要）

※なぜ必要か: 話者分離処理はアプリ本体（Electron）ではなく、この node.exe で別プロセスとして実行する。
Electronに内蔵されたNode.jsは独自ビルドのため、話者分離が使うネイティブ部品の読み込みに失敗する
（"External buffers are not allowed" エラー）。本物のNode.jsを使うことで回避する。

## 3. ffmpeg.exe（任意）

- 不要なケース: アプリ内で録音する場合、WAVを取り込む場合
- 必要なケース: **mp3 / m4a / aac などWAV以外の音声ファイルを取り込む場合**

https://www.gyan.dev/ffmpeg/builds/ の "essentials" ビルドなどから `ffmpeg.exe` を取得し、このフォルダに置く。

## 配置後の確認

アプリの「⚙設定」→「再チェック」で ✔ が付けばOK（whisper-cli.exe と node.exe は必須）。
