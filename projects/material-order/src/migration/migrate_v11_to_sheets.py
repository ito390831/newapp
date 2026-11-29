#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
migrate_v11_to_sheets.py
Excel v11 (MaterialOrder_v11_0_0.xlsx) → 新システム DB_MaterialOrder 初期データ生成

出力:
  out/DB_MaterialOrder_init.xlsx   … 全15シート(Google Sheetsへ「ファイル→インポート」で取込)
  out/csv/<table>.csv              … 同内容のCSV(UTF-8 BOM)
  out/migration_report.md          … 正規化結果・要確認事項

正規化ルール(Doc3 9.1 / GAS Util.normalizeName と同一仕様):
  材料名: 全角SP→半角SP, 連続SP→1, trim
  分類  : 半角カナ→全角カナ(NFKC), 全角英数→半角(NFKC), trim
  置場  : NFKC正規化 + 括弧統一 + 表記揺れマッピング表
"""
import sys, os, csv, re, unicodedata, datetime as dt
from collections import OrderedDict, Counter
from openpyxl import load_workbook, Workbook

SRC = sys.argv[1] if len(sys.argv) > 1 else "MaterialOrder_v11_0_0.xlsx"
OUT = sys.argv[2] if len(sys.argv) > 2 else "out"
os.makedirs(f"{OUT}/csv", exist_ok=True)
report = []

# ---------- 正規化 ----------
def norm_name(s):
    if s is None: return ""
    s = str(s).replace("\u3000", " ")
    s = re.sub(r" {2,}", " ", s)
    return s.strip()

def norm_nfkc(s):
    if s is None: return ""
    return unicodedata.normalize("NFKC", str(s)).strip()

# 置場の表記揺れマッピング(NFKC後の文字列 → 正規名)。未定義は NFKC結果をそのまま採用
LOC_MAP = {
    "材料倉庫(棚)": "材料倉庫(棚)",
    "材料倉庫(床)": "材料倉庫(床)",
    "材料倉庫":     "材料倉庫",
    "C工場":        "C工場",
    "D工場":        "D工場",
    "D工場(倉庫)":  "D工場倉庫",
    "D工場倉庫":    "D工場倉庫",
    "D工場 倉庫前緑の棚": "D工場倉庫前緑の棚",
    "AB工場間通路": "AB工場間通路",
    "AB工場間通路、D工場": "AB工場間通路",   # 複数指定→主を採用、原文はnoteに残す
}
# 置場→工場の紐付け(空=共通)
LOC_FACTORY = {"C工場": "C", "D工場": "D", "D工場倉庫": "D", "D工場倉庫前緑の棚": "D", "AB工場間通路": "AB"}

def norm_loc(s):
    if s is None: return "", ""
    k = norm_nfkc(s).replace("（", "(").replace("）", ")").replace("\u3000", " ")
    k = re.sub(r" {2,}", " ", k).strip()
    if k in LOC_MAP: return LOC_MAP[k], k
    report.append(f"- 置場 未定義表記(NFKC値を採用): `{k}`")
    return k, k

# ---------- 読込 ----------
wb = load_workbook(SRC, read_only=True, data_only=True)
def sheet(name):
    for n in wb.sheetnames:
        if name in n: return wb[n]
    raise KeyError(name)

# 材料マスタ: r5ヘッダ, r6〜
raw_mat = []
for row in sheet("材料マスタ").iter_rows(min_row=6, values_only=True):
    if row[0] is None or str(row[0]).strip() == "": continue
    raw_mat.append(row[:5])

# 休日マスタ: r5ヘッダ
raw_hol = []
for row in sheet("休日マスタ").iter_rows(min_row=6, values_only=True):
    if row[0] is None: continue
    raw_hol.append(row[:6])

# HOME 設定
home = {}
for row in sheet("HOME").iter_rows(min_row=28, max_row=66, values_only=True):
    if row[1]: home[str(row[1]).strip()] = row[2]

# ---------- M_Category / M_Location ----------
cats = OrderedDict(); locs = OrderedDict()
def cat_id(name):
    if name not in cats: cats[name] = f"CAT-{len(cats)+1:02d}"
    return cats[name]
def loc_id(name):
    if name not in locs: locs[name] = f"LOC-{len(locs)+1:02d}"
    return locs[name]

# ---------- M_Material ----------
mats = []; seen = {}; dup = []; miss_lt = []; miss_loc = []
for i, (name, cat, loc, lt, note) in enumerate(raw_mat, 1):
    n = norm_name(name)
    if n in seen:
        dup.append((n, seen[n], i)); continue
    seen[n] = i
    c = norm_nfkc(cat) or "未分類"
    lname, lraw = norm_loc(loc)
    mid = f"MAT-{len(mats)+1:04d}"
    lt_val = int(lt) if isinstance(lt, (int, float)) else ""
    if lt_val == "": miss_lt.append((mid, n))
    if lname == "": miss_loc.append((mid, n))
    note_parts = []
    if note: note_parts.append(str(note).strip())
    if n != str(name).strip(): note_parts.append(f"原文:{name}")
    if lraw and lraw != lname: note_parts.append(f"置場原文:{lraw}")
    mats.append(OrderedDict([
        ("material_id", mid), ("material_name", n), ("category_id", cat_id(c)),
        ("default_location_id", loc_id(lname) if lname else ""), ("supplier_id", ""),
        ("unit", "袋"), ("lead_time_days", lt_val), ("reorder_point", ""), ("safety_stock", ""),
        ("min_lot", 1), ("daily_usage_manual", ""), ("qr_code", ""), ("note", " / ".join(note_parts)),
        ("is_active", "TRUE"), ("updated_at", ""),
    ]))

# ---------- 各テーブル定義 ----------
T = OrderedDict()
T["M_Factory"] = (["factory_id","factory_name","manager_email","cc_emails","sort_order","is_active"], [
    ["AB","AB工場","","",1,"TRUE"],["C","C工場","","",2,"TRUE"],["D","D工場","","",3,"TRUE"],["D2F","D2F工場","","",4,"TRUE"]])
T["M_Material"] = (list(mats[0].keys()), [list(m.values()) for m in mats])
T["M_Category"] = (["category_id","name","sort_order","is_active"], [[v,k,i+1,"TRUE"] for i,(k,v) in enumerate(cats.items())])
T["M_Location"] = (["location_id","name","factory_id","is_active"], [[v,k,LOC_FACTORY.get(k,""),"TRUE"] for k,v in locs.items()])
T["M_Supplier"] = (["supplier_id","name","contact","note","is_active"], [])
T["M_Holiday"] = (["holiday_date","name","kind","group_id","deadline_date","group_days"],
    [[r[0].date() if isinstance(r[0],dt.datetime) else r[0], r[1], r[2] or "", r[3] or "", (r[4].date() if isinstance(r[4],dt.datetime) else r[4]) or "", r[5] or ""] for r in raw_hol])
T["M_Config"] = (["config_key","config_value","description"], [
    ["MAIL_TO", home.get("送信先メールアドレス(本社管理課)","") or "", "本社宛先"],
    ["MAIL_CC_DEFAULT", home.get("CC","") or "", "共通CC"],
    ["MAIL_SUBJECT_TPL", "【材料発注】{DATE} {FACTORY}", "件名テンプレ"],
    ["MAIL_TO_DEPT", home.get("送信先部署名(PDF表示用)","本社管理課") or "本社管理課", "PDF宛先部署"],
    ["SENDER_COMPANY", home.get("差出人会社名","") or "", "PDF差出"],
    ["PDF_TEMPLATE_ID", "", "TPL_発注書 のDocs ID(要設定)"],
    ["PDF_FOLDER_ID", "", "PDF保存先Drive ID(要設定)"],
    ["BACKUP_FOLDER_ID", "", "Backup Drive ID(要設定)"],
    ["DEADLINE_WARN_DAYS", home.get("連休前締切警告日数",3) or 3, "連休前警告日数"],
    ["USAGE_WINDOW_DAYS", 30, "消費量集計期間"],
    ["REPLENISH_TARGET_DAYS", 14, "補充目標日数"],
    ["EXCESS_DAYS", 60, "過剰判定日数"],
    ["RECEIVE_REMIND_HOURS", 24, "未受領リマインド"],
    ["BACKUP_KEEP_DAILY", 30, "日次バックアップ世代"],
])
T["M_User"] = (["email","name","factory_id","role","is_active"], [["<sysadmin@domain>","システム管理者","","SysAdmin","TRUE"]])
T["T_OrderHeader"] = (["order_id","factory_id","week_start","status","created_by","created_at","sent_at","sent_by","pdf_url","gmail_message_id","received_at","received_by","return_comment","updated_at","updated_by"], [])
T["T_OrderLine"] = (["line_id","order_id","material_id","delivery_date","quantity","location_id","note","created_by","created_at","updated_at","updated_by"], [])
T["T_StockTxn"] = (["txn_id","material_id","factory_id","txn_date","txn_type","quantity","sign","order_line_id","status","created_by","created_at"], [])
T["T_StockSnapshot"] = (["snap_id","material_id","factory_id","on_hand","on_order","avg_daily_usage","reorder_point_calc","reorder_point_eff","recommended_qty","days_of_stock","stock_status","counted_qty","updated_at"], [])
T["L_SendLog"] = (["log_id","order_id","sent_at","to","cc","subject","pdf_url","result","error_msg","message_id"], [])
T["L_Audit"] = (["log_id","at","user","table","key","action","detail"], [])
T["L_Error"] = (["log_id","at","function","ref_id","error_type","message","resolved"], [])
T["V_OrderFlat"] = (["order_id","factory_id","factory_name","week_start","status","sent_at","received_at","material_id","material_name","category","delivery_date","quantity"], [])
T["V_StockDaily"] = (["snap_date","material_id","material_name","factory_id","on_hand","on_order","reorder_point_eff","stock_status"], [])

# ---------- 出力 ----------
wbo = Workbook(); wbo.remove(wbo.active)
for name, (hdr, rows) in T.items():
    ws = wbo.create_sheet(name); ws.append(hdr)
    for r in rows: ws.append(r)
    ws.freeze_panes = "A2"
    with open(f"{OUT}/csv/{name}.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f); w.writerow(hdr); w.writerows(rows)
wbo.save(f"{OUT}/DB_MaterialOrder_init.xlsx")

# ---------- レポート ----------
R = [f"# 移行レポート ({dt.date.today()})", "", f"元: {SRC}", "",
     "## 件数", f"- 材料: {len(raw_mat)}件 → M_Material {len(mats)}件 (重複除外 {len(dup)})",
     f"- 分類: {len(cats)}件", f"- 置場: {len(locs)}件", f"- 休日: {len(raw_hol)}件", ""]
R += ["## 分類 正規化結果"] + [f"- {v}: {k}" for k,v in cats.items()] + [""]
R += ["## 置場 正規化結果"] + [f"- {v}: {k} (工場:{LOC_FACTORY.get(k,'共通')})" for k,v in locs.items()] + [""]
R += ["## 要確認 (U-05)"]
R += [f"### 標準納期 未設定 {len(miss_lt)}件"] + [f"- {m} {n}" for m,n in miss_lt] + [""]
R += [f"### 置場 未設定 {len(miss_loc)}件"] + [f"- {m} {n}" for m,n in miss_loc] + [""]
R += [f"### 材料名 重複(正規化後) {len(dup)}件"] + [f"- {n} (行{a}/{b})" for n,a,b in dup] + [""]
R += ["## 警告"] + (sorted(set(report)) or ["- なし"]) + [""]
R += ["## 手動設定が必要な項目", "- M_Config: PDF_TEMPLATE_ID / PDF_FOLDER_ID / BACKUP_FOLDER_ID / MAIL_TO(実アドレス)",
      "- M_User: 実ユーザーを追加(<sysadmin@domain> は置換)", "- M_Factory: manager_email / cc_emails",
      "- M_Material: unit は全件「袋」仮置き。reorder_point/safety_stock は担当者ヒアリング(9.1 #6)",
      "- M_Supplier: 未整備(空)。必要に応じて追加"]
open(f"{OUT}/migration_report.md", "w", encoding="utf-8").write("\n".join(R))
print("\n".join(R))
