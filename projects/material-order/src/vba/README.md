# src/vba について

## ファイル

| ファイル | 中身 | 版 |
|---|---|---|
| modOrderSystem.bas | VBAモジュール modOrderSystem | v11.0.0 NG1〜NG6修正済み（最新） |
| modInventoryLink.bas | VBAモジュール modInventoryLink | v11.0.0 NG1〜NG6修正済み（最新） |
| MaterialOrder_v11_0_0.xlsx | VBAモジュール modOrderSystem のテキスト | v11.0.0 修正前（旧版） |

いずれも文字コードCP932（Shift_JIS系）、改行CRLF。テキストエディタで開くときはCP932を指定すること。
GitHub上で文字化けして見える場合も、ファイルの破損ではない（CP932のため）。

## MaterialOrder_v11_0_0.xlsx は Excelファイルではない

- 拡張子は `.xlsx` だが、**中身はVBAモジュール `modOrderSystem` のテキスト**（`Attribute VB_Name = "modOrderSystem"` で始まる）
- 版：v11.0.0（NG1〜NG6修正前）／1559行
- Excelで開いても読めない
- 最新版は同じフォルダの `modOrderSystem.bas`。このファイルは旧版として残している

## 名前を変えていない理由

claude.ai Project からGitHubへ移したとき、「既存ファイルの内容・名前は1文字も変えない」ルールでコピーしたため。
Project登録時（2026-05-29）に `.bas` を誤って `.xlsx` の名前でアップロードしたものと見られる（2026-09-18チャットでも誤アップロードと記録あり）。

## 今後の扱い（未決）

- 名前を変える（例：`modOrderSystem_v11_0_0_old.bas`）か、削除するかは未決
- 名前を変える場合は `git mv` を使うと履歴が残る
- 削除しても、修正前の版はGitの履歴に残る
