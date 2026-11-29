# models フォルダ 配置手順

**モデルは一度ダウンロードすればオフラインで動作する。会議音声・議事録が外部へ送信されることはない。**
社内配布時は、ダウンロード済みの models フォルダごと NAS に置いて各PCへコピーするのが早い。
※アプリ設定画面の「モデルフォルダ」を、このフォルダに向けること。

## 完成後のフォルダ構造（この形になっていればOK）

```
models/
├─ ggml-medium.bin                                              ← 文字起こし
├─ 3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx   ← 話者埋め込み
└─ sherpa-onnx-pyannote-segmentation-3-0/
   └─ model.onnx                                                ← 話者区間検出
```

## 1. 文字起こしモデル（必須／1つ選ぶ）

配布元: https://huggingface.co/ggerganov/whisper.cpp/tree/main

| ファイル名 | サイズ | 日本語精度 | 速度 |
|---|---|---|---|
| ggml-small.bin | 約 0.5GB | 実用下限 | 速い |
| **ggml-medium.bin（推奨）** | 約 1.5GB | 実用十分 | 中 |
| ggml-large-v3.bin | 約 3GB | 最良 | 遅い（GPU推奨） |

ダウンロードした .bin を **リネームせず** このフォルダ直下に置く。
複数置けばアプリの設定画面で切り替え可能。

## 2. 話者分離モデル（必須／2つとも）

配布元: https://github.com/k2-fsa/sherpa-onnx/releases

(a) 話者区間検出
- `sherpa-onnx-pyannote-segmentation-3-0.tar.bz2` を "speaker-segmentation-models" タグから取得
- 展開すると `sherpa-onnx-pyannote-segmentation-3-0/` フォルダ（中に model.onnx）ができる
- **フォルダごと** このフォルダに置く（フォルダ名は変更しない）

(b) 話者埋め込み
- `3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx` を "speaker-recongition-models" タグから取得
  ※配布元のタグ名の綴りは "recongition"（原文ママ）
- **リネームせず** このフォルダ直下に置く
- 別の埋め込みモデルを使う場合は、ファイル名をアプリ設定の「話者埋め込み」欄に合わせること

## 配置後の確認

アプリの「⚙設定」→「再チェック」で ✔ が付けばOK。
