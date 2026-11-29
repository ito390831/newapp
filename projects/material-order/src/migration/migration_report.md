# 移行レポート (2026-09-18)

元: /mnt/user-data/uploads/MaterialOrder_v11_0_0.xlsx

## 件数
- 材料: 118件 → M_Material 118件 (重複除外 0)
- 分類: 11件
- 置場: 8件
- 休日: 35件

## 分類 正規化結果
- CAT-01: 神星
- CAT-02: ウベ
- CAT-03: 東レ
- CAT-04: レオナ
- CAT-05: その他PA
- CAT-06: トヨラック
- CAT-07: ノバテック
- CAT-08: その他PP
- CAT-09: ジュラコン
- CAT-10: ペルプレン
- CAT-11: その他

## 置場 正規化結果
- LOC-01: 材料倉庫(棚) (工場:共通)
- LOC-02: 材料倉庫(床) (工場:共通)
- LOC-03: AB工場間通路 (工場:AB)
- LOC-04: C工場 (工場:C)
- LOC-05: D工場倉庫 (工場:D)
- LOC-06: 材料倉庫 (工場:共通)
- LOC-07: D工場 (工場:D)
- LOC-08: D工場倉庫前緑の棚 (工場:D)

## 要確認 (U-05)
### 標準納期 未設定 14件
- MAT-0044 53G33 B33B0
- MAT-0055 453Y-X04-R1G7
- MAT-0056 453Y-X4-109B1
- MAT-0057 470Y-TG1-2M157
- MAT-0060 470Y-TG1-TB193
- MAT-0061 451-X50-101B
- MAT-0079 LA880-AC20653-T
- MAT-0098 S3001-KP9081
- MAT-0099 S3001-KP6070
- MAT-0100 S3001-KP6379
- MAT-0101 S6001-KP6010
- MAT-0111 サントプレーン121-55W241
- MAT-0117 ミラストマー 907BKS
- MAT-0118 レニー2620 ＢＬＫ01

### 置場 未設定 13件
- MAT-0006 ジュラコンM90SPL-T6A827
- MAT-0043 1402S-A6653
- MAT-0056 453Y-X4-109B1
- MAT-0057 470Y-TG1-2M157
- MAT-0058 470Y-TG1-20670
- MAT-0059 451-X50-109B
- MAT-0060 470Y-TG1-TB193
- MAT-0061 451-X50-101B
- MAT-0079 LA880-AC20653-T
- MAT-0094 M90-02 CF2001
- MAT-0116 TERABO REZIN-TR650MG30
- MAT-0117 ミラストマー 907BKS
- MAT-0118 レニー2620 ＢＬＫ01

### 材料名 重複(正規化後) 0件

## 警告
- なし

## 手動設定が必要な項目
- M_Config: PDF_TEMPLATE_ID / PDF_FOLDER_ID / BACKUP_FOLDER_ID / MAIL_TO(実アドレス)
- M_User: 実ユーザーを追加(<sysadmin@domain> は置換)
- M_Factory: manager_email / cc_emails
- M_Material: unit は全件「袋」仮置き。reorder_point/safety_stock は担当者ヒアリング(9.1 #6)
- M_Supplier: 未整備(空)。必要に応じて追加