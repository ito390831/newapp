// ==========================================================
// 遅延連絡システム - Google Apps Script バックエンド
// （v2: doGet に getUnpaid エンドポイント追加版）
// （v3: フタバ産業・村上開明堂 納品先フォールバック対応）
// ==========================================================

var LOG_SHEET_NAME    = "送信ログ";
var CONFIG_SHEET_NAME = "設定";
var MININ_SHEET_NAME  = "未納管理";
var HANKAI_SHEET_NAME = "挽回履歴";


// ==========================================================
// 未納管理ID生成
// ==========================================================
function generateMininId() {
  // UUID先頭8桁＋タイムスタンプで一意性確保
  var uuid = Utilities.getUuid().replace(/-/g, "").substring(0, 8);
  return "M" + Date.now() + "_" + uuid;
}


// ==========================================================
// 未納管理
// ==========================================================

// 未納管理シートを全リセット（テストデータ削除用）
function resetMininSheet() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MININ_SHEET_NAME);
  if (!sheet) { Logger.log("未納管理シートが存在しません"); return; }
  var last = sheet.getLastRow();
  if (last > 1) {
    sheet.deleteRows(2, last - 1);
    Logger.log("未納管理シートをリセットしました（" + (last - 1) + "行削除）");
  } else {
    Logger.log("削除対象行なし");
  }
}

// 「100（20×5）」→ 100 に変換
function parseQty(val) {
  if (!val) return 0;
  var str = String(val).trim();
  var m = str.match(/^([\d.]+)/);
  return m ? parseFloat(m[1]) : 0;
}

// 納品先固定（フォームに納品先入力欄が無いセクション用フォールバック）
// buildExcel内のnoNohinsaki判定と同じ命名規則に合わせる
function fallbackNohinsaki(secName) {
  if (secName.indexOf("フタバ") !== -1) return "フタバ産業";
  if (secName.indexOf("村上") !== -1)   return "村上開明堂";
  return "";
}

// 日付値を文字列に正規化（Dateオブジェクトのみ変換、文字列は触らない）
function normDate(val) {
  if (val === null || val === undefined || val === "") return "";
  if (val instanceof Date) return (val.getMonth() + 1) + "/" + val.getDate();
  return String(val).trim();
}

// 未納管理シート取得/作成
function getOrCreateMininSheet() {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(MININ_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(MININ_SHEET_NAME);
    var hdrs = [["品番","顧客納入日","未納数量","初回連絡日","背番号","納品先","ID","挽回予定"]];
    sheet.getRange(1,1,1,8).setValues(hdrs)
      .setFontWeight("bold")
      .setBackground("#2e5c3e")
      .setFontColor("#f9fbe7");
    sheet.setColumnWidth(1,180);
    sheet.setColumnWidth(2,90);
    sheet.setColumnWidth(3,80);
    sheet.setColumnWidth(4,100);
    sheet.setColumnWidth(5,80);
    sheet.setColumnWidth(6,150);
    sheet.setColumnWidth(7,160);
    sheet.setColumnWidth(8,120);
    return sheet;
  }
  // 既存シート：G列が「ID」でなければ追加＋既存行に自動採番
  var headerG = String(sheet.getRange(1, 7).getValue()).trim();
  if (headerG !== "ID") {
    sheet.getRange(1, 7).setValue("ID")
      .setFontWeight("bold")
      .setBackground("#2e5c3e")
      .setFontColor("#f9fbe7");
    sheet.setColumnWidth(7, 160);
    var lastRow = sheet.getLastRow();
    for (var r = 2; r <= lastRow; r++) {
      var cur = sheet.getRange(r, 7).getValue();
      if (!cur) {
        sheet.getRange(r, 7).setValue(generateMininId());
      }
    }
  }
  // 既存シート：H列が「挽回予定」でなければ追加
  var headerH = String(sheet.getRange(1, 8).getValue()).trim();
  if (headerH !== "挽回予定") {
    sheet.getRange(1, 8).setValue("挽回予定")
      .setFontWeight("bold")
      .setBackground("#2e5c3e")
      .setFontColor("#f9fbe7");
    sheet.setColumnWidth(8, 120);
  }
  return sheet;
}

// 挽回履歴シート取得/作成
function getOrCreateHankaiSheet() {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(HANKAI_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(HANKAI_SHEET_NAME);
    var hdrs = [[
      "品番","顧客納入日","未納数量(挽回前)","初回連絡日","背番号","納品先",
      "挽回連絡日時","挽回数量","残数量","出荷日","完了フラグ","担当者","元行ID","備考"
    ]];
    sheet.getRange(1,1,1,14).setValues(hdrs)
      .setFontWeight("bold")
      .setBackground("#1A5276")
      .setFontColor("#f9fbe7");
    var widths = [180,90,110,100,80,150,140,80,80,90,100,100,160,200];
    widths.forEach(function(w, i){ sheet.setColumnWidth(i+1, w); });
  }
  return sheet;
}

// 挽回履歴1行追加
function appendHankaiHistory(rec) {
  var sheet = getOrCreateHankaiSheet();
  sheet.appendRow([
    rec.hinban,
    "'" + rec.nohinDate,
    rec.miniBeforeKaibai,
    rec.shokaiRenrakubi,
    rec.seno,
    rec.nohinsaki,
    new Date(),
    rec.kaibaiQty,
    rec.remaining,
    rec.shukkaDate,
    rec.completionFlag,
    rec.tanto,
    rec.mininId,
    rec.biko
  ]);
}

// 未納管理シート更新（遅延・挽回の送信時に呼ぶ）
function updateMininSheet(data) {
  var sheet   = getOrCreateMininSheet();
  var today   = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy/MM/dd");
  var tanto   = data.tanto || "";

  data.sections.forEach(function(sec) {
    var isKaibai = sec.type === "kaibai";
    var isDelay  = sec.type === "delay"; // 先行納入(senkou)は未納管理対象外

    sec.items.forEach(function(item) {
      var hinban    = (item.hinban || "").trim();
      var nohinDate = normDate(item.nohinDate || "");
      if (!hinban || !nohinDate) return;

      if (isDelay) {
        // 未納数量 = 受注数 - 出荷数
        var juchusu = parseQty(item.juchusu);
        var shukka  = parseQty(item.shukka);
        var minin   = juchusu - shukka;
        if (minin <= 0) return;

        // 既存行検索
        var allData = sheet.getDataRange().getValues();
        var found   = -1;
        for (var i = 1; i < allData.length; i++) {
          if (String(allData[i][0]).trim() === hinban &&
              normDate(allData[i][1]) === nohinDate) {
            found = i + 1; // 1-indexed
            break;
          }
        }
        if (found > 0) {
          // 既存行：未納数量を加算（IDは維持）
          var cur = parseQty(sheet.getRange(found, 3).getValue());
          sheet.getRange(found, 3).setValue(cur + minin);
          // 納品先が空なら補完（過去に空欄登録された行の自己修復）
          var curNohinsaki = sheet.getRange(found, 6).getValue();
          if (!curNohinsaki) {
            var fb = item.nohinsaki || fallbackNohinsaki(sec.name);
            if (fb) sheet.getRange(found, 6).setValue(fb);
          }
          // 挽回予定：常に最新値で上書き
          sheet.getRange(found, 8).setValue(item.kaibai_yotei || "");
        } else {
          // 新規追加（ID付与）
          sheet.appendRow([
            hinban,
            "'" + nohinDate,  // 文字列強制（Dateオブジェクト化を防ぐ）
            minin,
            today,
            item.seno    || "",
            item.nohinsaki || fallbackNohinsaki(sec.name),
            generateMininId(),
            item.kaibai_yotei || ""
          ]);
        }

      } else if (isKaibai) {
        // 挽回：未納数量を減算＋履歴記録
        var kaibaiShukka = parseQty(item.shukka);
        if (kaibaiShukka <= 0) return;

        var allData = sheet.getDataRange().getValues();
        var matched = false;

        for (var i = allData.length - 1; i >= 1; i--) {
          if (String(allData[i][0]).trim() === hinban &&
              normDate(allData[i][1]) === nohinDate) {
            var cur          = parseQty(allData[i][2]);
            var remaining    = cur - kaibaiShukka;
            var shokaiRenraku = allData[i][3] || "";
            var seno         = allData[i][4] || "";
            var nohinsaki    = allData[i][5] || "";
            var mininId      = String(allData[i][6] || "").trim();

            // 完了フラグ判定
            var compFlag;
            if (remaining > 0)       compFlag = "部分挽回";
            else if (remaining === 0) compFlag = "完了";
            else                      compFlag = "完了（過剰）";

            // 挽回履歴に記録
            appendHankaiHistory({
              hinban:           hinban,
              nohinDate:        nohinDate,
              miniBeforeKaibai: cur,
              shokaiRenrakubi:  shokaiRenraku,
              seno:             seno,
              nohinsaki:        nohinsaki,
              kaibaiQty:        kaibaiShukka,
              remaining:        remaining,
              shukkaDate:       item.shukkaDate || "",
              completionFlag:   compFlag,
              tanto:            tanto,
              mininId:          mininId,
              biko:             item.biko || ""
            });

            // 未納管理シート更新
            if (remaining <= 0) {
              sheet.deleteRow(i + 1);
            } else {
              sheet.getRange(i + 1, 3).setValue(remaining);
            }
            matched = true;
            break;
          }
        }

        if (!matched) {
          Logger.log("[挽回警告] 未納行なしで挽回連絡: 品番=" + hinban +
                     " 顧客納入日=" + nohinDate + " 挽回数=" + kaibaiShukka);
        }
      }
    });
  });
}

// 未納残件データ取得（HTML引き継ぎ用）
function getUnpaidItems() {
  var data = getMininData();
  return JSON.stringify(data.map(function(row) {
    return {
      hinban:    String(row[0] || "").trim(),
      nohinDate: normDate(row[1]),  // Dateオブジェクト→"M/d"に正規化
      minin:     row[2] || 0,
      seno:      String(row[4] || "").trim(),
      nohinsaki: String(row[5] || "").trim()
    };
  }));
}

// 未納残件データ取得（Excel出力用）
function getMininData() {
  var sheet   = getOrCreateMininSheet();
  var allData = sheet.getDataRange().getValues();
  if (allData.length <= 1) return []; // ヘッダーのみ
  return allData.slice(1).filter(function(row) {
    return row[0] && parseQty(row[2]) > 0;
  });
}

// ==========================================================
// 設定シート読み込み
// ==========================================================
function getConfig() {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG_SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(CONFIG_SHEET_NAME);
    var defaults = [
      ["項目",        "値",                       "説明"],
      ["MAIL_TO",    "densan@example.co.jp",      "★送信先メールアドレス（必ず変更）"],
      ["MAIL_CC",    "",                           "CCアドレス（不要なら空欄）"],
      ["MAIL_FROM",  "",                           "送信者表示名（空欄=担当者名）"],
      ["FOLDER_NAME","遅延連絡",                   "Googleドライブ保存フォルダ名"],
    ];
    sheet.getRange(1,1,defaults.length,3).setValues(defaults);
    sheet.getRange(1,1,1,3).setFontWeight("bold").setBackground("#d0e4f7");
    sheet.setColumnWidth(1, 140);
    sheet.setColumnWidth(2, 260);
    sheet.setColumnWidth(3, 220);
  }

  var data   = sheet.getDataRange().getValues();
  var config = {};
  for (var i = 1; i < data.length; i++) {
    var key = String(data[i][0]).trim();
    var val = String(data[i][1]).trim();
    if (key) config[key] = val;
  }

  if (!config["MAIL_TO"] || config["MAIL_TO"] === "densan@example.co.jp") {
    throw new Error("送信先メールアドレスが未設定です。スプレッドシートの「設定」シートでMAIL_TOを設定してください。");
  }

  return {
    MAIL_TO:     config["MAIL_TO"]     || "",
    MAIL_CC:     config["MAIL_CC"]     || "",
    MAIL_FROM:   config["MAIL_FROM"]   || "",
    FOLDER_NAME: config["FOLDER_NAME"] || "遅延連絡",
    SHEET_NAME:  LOG_SHEET_NAME,
  };
}

// ==========================================================
// google.script.run用
// ==========================================================
function processForm(jsonStr) {
  try {
    var data   = JSON.parse(jsonStr);
    var CONFIG = getConfig();
    writeLog(data, CONFIG);
    var result = sendReport(data, CONFIG);
    return { status: "ok", message: result };
  } catch(err) {
    throw new Error(err.message);
  }
}

// ==========================================================
// doPost / doGet
// ==========================================================
function doPost(e) {
  try {
    var data   = JSON.parse(e.parameter.data);
    var CONFIG = getConfig();
    writeLog(data, CONFIG);
    var result = sendReport(data, CONFIG);
    return ContentService
      .createTextOutput(JSON.stringify({ status: "ok", message: result }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: "error", message: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  // [追加] 未納リストJSON取得
  if (e.parameter && e.parameter.action === "getUnpaid") {
    try {
      var items = JSON.parse(getUnpaidItems());
      return ContentService
        .createTextOutput(JSON.stringify({ status: "ok", items: items }))
        .setMimeType(ContentService.MimeType.JSON);
    } catch(err) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: "error", message: err.message }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // [既存] 遅延連絡データ送信
  if (e.parameter && e.parameter.data) {
    try {
      var data   = JSON.parse(e.parameter.data);
      var CONFIG = getConfig();
      writeLog(data, CONFIG);
      var result = sendReport(data, CONFIG);
      return ContentService
        .createTextOutput(JSON.stringify({ status: "ok", message: result }))
        .setMimeType(ContentService.MimeType.JSON);
    } catch(err) {
      return ContentService
        .createTextOutput(JSON.stringify({ status: "error", message: err.message }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }

  // [既存] HTMLフォーム表示
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('遅延連絡入力')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}


// ==========================================================
// ログ記録
// ==========================================================
function writeLog(data, CONFIG) {
  var ss    = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONFIG.SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.SHEET_NAME);
    sheet.appendRow([
      "送信日時","区分","担当者","セクション",
      "品番","背番号","受入","受注数/納期","出荷数",
      "納品先","挽回予定/出荷日","遅延理由/備考"
    ]);
    sheet.getRange(1,1,1,12).setFontWeight("bold");
  }

  var now      = new Date();
  var shift    = data.shift;
  var tanto    = data.tanto;

  data.sections.forEach(function(sec) {
    sec.items.forEach(function(item) {
      sheet.appendRow([
        now, shift, tanto, sec.name,
        item.hinban       || "",
        item.seno         || "",
        item.ukire        || "",
        item.juchusu      || "",
        item.shukka       || "",
        item.nohinsaki    || "",
        item.kaibai_yotei || item.shukkaDate  || "",
        item.riyu         || item.biko        || ""
      ]);
    });
    if (sec.items.length === 0) {
      sheet.appendRow([now, shift, tanto, sec.name, "無し","","","","","","",""]);
    }
  });
}

// ==========================================================
// メール送信
// ==========================================================
function sendReport(data, CONFIG) {
  var dateStr  = data.date;
  var shiftStr = data.shift === "AM" ? "午前便" : "午後便";
  var tanto    = data.tanto;

  // 未納管理シートを更新（Excel生成前に実行）
  updateMininSheet(data);

  var body      = buildMailBody(data, dateStr, shiftStr, tanto);
  var excelBlob = buildExcel(data, dateStr, shiftStr, tanto);

  var folder   = getOrCreateFolder(CONFIG.FOLDER_NAME);
  var fileName = dateStr.replace(/\//g,"-") + "_" + shiftStr + "_" + tanto + ".xlsx";
  folder.createFile(excelBlob.setName(fileName));

  var subject = "【遅延連絡】" + dateStr + " " + shiftStr + " 担当:" + tanto;
  GmailApp.sendEmail(CONFIG.MAIL_TO, subject, body, {
    cc:          CONFIG.MAIL_CC,
    name:        CONFIG.MAIL_FROM || tanto,
    attachments: [excelBlob],
    replyTo:     Session.getActiveUser().getEmail()
  });

  return "送信完了: " + fileName;
}

// ==========================================================
// メール本文生成
// ==========================================================
function buildMailBody(data, dateStr, shift, tanto) {
  var lines = [];
  lines.push("㈱鈴木化学工業所　電算室");
  lines.push("竹内様　cc植田様");
  lines.push("");
  lines.push("お世話になっております。");
  lines.push(shift + "の連絡をお送りします。");
  lines.push("");
  lines.push("【連絡日付】" + dateStr);
  lines.push("【区　　分】" + shift);
  lines.push("【担 当 者】" + tanto);
  lines.push("");
  lines.push("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

  data.sections.forEach(function(sec) {
    lines.push("");
    lines.push("◆ " + sec.name);
    if (sec.items.length === 0) {
      lines.push("  無し");
    } else {
      sec.items.forEach(function(item, i) {
        lines.push("  [" + (i+1) + "]");
        if (item.hinban)       lines.push("    品番      : " + item.hinban);
        if (item.seno)         lines.push("    背番号    : " + item.seno);
        if (item.ukire)        lines.push("    受入      : " + item.ukire);
        if (item.nohinDate)    lines.push("    顧客納入日: " + item.nohinDate);
        var jchu = formatQty(item, "juchusu");
        if (jchu)              lines.push("    受注数    : " + jchu);

        var shk = formatQty(item, "shukka");
        if (shk)               lines.push("    出荷数    : " + shk);
        if (item.nohinsaki)    lines.push("    納品先    : " + item.nohinsaki);
        if (item.kaibai_yotei) lines.push("    挽回予定  : " + item.kaibai_yotei);
        if (item.shukkaDate)   lines.push("    出荷日    : " + item.shukkaDate);
        if (item.riyu)         lines.push("    遅延理由  : " + item.riyu);
        if (item.biko)         lines.push("    備考      : " + item.biko);
      });
    }
  });

  lines.push("");
  lines.push("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  lines.push("");
  lines.push("以上、よろしくお願いいたします。");
  lines.push(tanto);
  return lines.join("\n");
}

// ==========================================================
// Excel生成（スタイル付き）
// ==========================================================
// 数量フォーマット（収容数×箱数があれば「100（20×5）」形式）
function formatQty(item, qtyKey) {
  var qty = item[qtyKey] || "";
  var cap = item[qtyKey + "_cap"] || "";
  var box = item[qtyKey + "_box"] || "";
  if (!qty) return "";
  if (cap && box) return qty + "（" + cap + "×" + box + "）";
  return qty;
}

function buildExcel(data, dateStr, shiftStr, tanto) {
  var tmpSS = SpreadsheetApp.create("tmp_chien_" + Date.now());
  var sheet = tmpSS.getActiveSheet();
  sheet.setName("遅延連絡");

  // ----- カラー定数 -----
  var C_HEADER_BG  = "#2e5c3e"; var C_HEADER_FG  = "#f9fbe7";
  var C_DELAY_BG   = "#FAD7CC"; var C_DELAY_FG   = "#C0392B";
  var C_KAIBAI_BG  = "#D4E8FA"; var C_KAIBAI_FG  = "#1A5276";
  var C_SENKOU_BG  = "#D4EFDF"; var C_SENKOU_FG  = "#1E6B40";
  var C_COL_HDR_BG = "#2e5c3e"; var C_COL_HDR_FG = "#f9fbe7";
  var C_NASHI_FG   = "#aaaaaa"; var C_NASHI_BG   = "#fafafa";
  var C_ALT_BG     = "#f9fbe7";
  var TOTAL_COLS   = 9;

  var currentRow = 1;

  // ----- ヘルパー -----
  function setRowBg(row, bg, cols) {
    cols = cols || TOTAL_COLS;
    sheet.getRange(row, 1, 1, cols).setBackground(bg);
  }
  function styleRange(row, col, numRows, numCols, opts) {
    var range = sheet.getRange(row, col, numRows, numCols);
    if (opts.bg)        range.setBackground(opts.bg);
    if (opts.fg)        range.setFontColor(opts.fg);
    if (opts.bold)      range.setFontWeight("bold");
    if (opts.size)      range.setFontSize(opts.size);
    if (opts.italic)    range.setFontStyle("italic");
    if (opts.halign)    range.setHorizontalAlignment(opts.halign);
    if (opts.valign)    range.setVerticalAlignment(opts.valign);
    if (opts.wrap)      range.setWrap(true);
    if (opts.border)    range.setBorder(true, true, true, true, true, true, "#c0c0c0", SpreadsheetApp.BorderStyle.SOLID);
    if (opts.borderOuter) range.setBorder(true, true, true, true, false, false, "#2e5c3e", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    if (opts.borderBottom2) range.setBorder(false, false, true, false, false, false, "#1b5e20", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
    return range;
  }

  // ----- タイトル行 -----
  sheet.setRowHeight(currentRow, 36); // タイトル（行高27）
  sheet.getRange(currentRow, 1).setValue("遅延連絡");
  styleRange(currentRow, 1, 1, TOTAL_COLS, {bg: C_HEADER_BG, fg: C_HEADER_FG, bold: true, size: 14});
  currentRow++;

  // ----- メタ情報 -----
  var meta = [["連絡日付", dateStr], ["区分", shiftStr], ["担当者", tanto]];
  meta.forEach(function(m) {
    sheet.setRowHeight(currentRow, 36);
    sheet.getRange(currentRow, 1).setValue(m[0]);
    sheet.getRange(currentRow, 2).setValue(m[1]);
    styleRange(currentRow, 1, 1, 1, {bg: C_COL_HDR_BG, fg: "#555555", bold: true, size: 9});
    styleRange(currentRow, 2, 1, TOTAL_COLS - 1, {size: 9});
    currentRow++;
  });

  // ----- セクション出力 -----
  data.sections.forEach(function(sec) {
    var name     = sec.name;
    var isKaibai = sec.type === "kaibai";
    var isSenkou = sec.type === "senkou";
    // 納品先なし判定（フタバ・村上開明堂）
    var noNohinsaki = (name.indexOf("フタバ") !== -1 || name.indexOf("村上") !== -1);

    // セクション色
    var secBg, secFg;
    if (isKaibai)      { secBg = C_KAIBAI_BG; secFg = C_KAIBAI_FG; }
    else if (isSenkou) { secBg = C_SENKOU_BG; secFg = C_SENKOU_FG; }
    else               { secBg = C_DELAY_BG;  secFg = C_DELAY_FG;  }

    // セクションヘッダー
    currentRow++;  // 空白行
    sheet.setRowHeight(currentRow, 22);
    sheet.getRange(currentRow, 1).setValue(name);
    styleRange(currentRow, 1, 1, TOTAL_COLS, {bg: secBg, fg: secFg, bold: true, size: 11});
    currentRow++;

    // 列ヘッダー
    var colHdrs;
    if (isKaibai) {
      colHdrs = ["品番","背番号","受入","顧客納入日","出荷数","納品先","出荷日","備考"];
    } else if (isSenkou) {
      colHdrs = ["品番","背番号","受入","顧客納入日","受注数","出荷数","納品先","納入予定","先行理由"];
    } else if (noNohinsaki) {
      colHdrs = ["品番","背番号","受入","顧客納入日","受注数","出荷数","挽回予定","遅延理由",""];
    } else {
      colHdrs = ["品番","背番号","受入","顧客納入日","受注数","出荷数","納品先","挽回予定","遅延理由"];
    }
    sheet.setRowHeight(currentRow, 22);
    var hCols = colHdrs.length;
    sheet.getRange(currentRow, 1, 1, hCols).setValues([colHdrs]);
    styleRange(currentRow, 1, 1, hCols, {bg: C_COL_HDR_BG, fg: C_COL_HDR_FG, bold: true, size: 9, halign: "center", border: true, borderBottom2: true});
    currentRow++;

    // データ行 or 無し
    if (sec.items.length === 0) {
      sheet.setRowHeight(currentRow, 22);
      sheet.getRange(currentRow, 1).setValue("　無し");
      sheet.getRange(currentRow, 1, 1, TOTAL_COLS).merge();
      styleRange(currentRow, 1, 1, TOTAL_COLS, {bg: C_NASHI_BG, fg: C_NASHI_FG, italic: true, size: 9, border: true});
      currentRow++;
    } else {
      sec.items.forEach(function(item, idx) {
        var bg = (idx % 2 === 1) ? C_ALT_BG : "#FFFFFF";
        var rowData;
        if (isKaibai) {
          rowData = [
            item.hinban||"", item.seno||"", item.ukire||"",
            item.nohinDate||"", formatQty(item,"shukka"), item.nohinsaki||"",
            item.shukkaDate||"", item.biko||""
          ];
        } else if (isSenkou) {
          rowData = [
            item.hinban||"", item.seno||"", item.ukire||"",
            item.nohinDate||"", formatQty(item,"juchusu"), formatQty(item,"shukka"), item.nohinsaki||"",
            item.kaibai_yotei||"", item.riyu||""
          ];
        } else if (noNohinsaki) {
          rowData = [
            item.hinban||"", item.seno||"", item.ukire||"",
            item.nohinDate||"", formatQty(item,"juchusu"), formatQty(item,"shukka"),
            item.kaibai_yotei||"", item.riyu||"", ""
          ];
        } else {
          rowData = [
            item.hinban||"", item.seno||"", item.ukire||"",
            item.nohinDate||"", formatQty(item,"juchusu"), formatQty(item,"shukka"), item.nohinsaki||"",
            item.kaibai_yotei||"", item.riyu||""
          ];
        }
        sheet.setRowHeight(currentRow, 22);
        var nCols = rowData.length;
        sheet.getRange(currentRow, 1, 1, nCols).setValues([rowData]);
        styleRange(currentRow, 1, 1, nCols, {bg: bg, size: 9, border: true});
        // 日付列を右揃え
        var dateCols = isKaibai ? [4, 7] : isSenkou ? [4, 8] : noNohinsaki ? [4, 7] : [4, 8];
        dateCols.forEach(function(col) {
          if (col <= nCols) sheet.getRange(currentRow, col).setHorizontalAlignment("right");
        });
        currentRow++;
      });
    }
  });

  // ----- 列幅設定 -----
  var colWidths = [135, 135, 135, 135, 135, 135, 135, 135, 135]; // 全列18相当（135px）
  colWidths.forEach(function(w, i) {
    sheet.setColumnWidth(i + 1, w);
  });

  // ----- Excelエクスポート -----
  // 全体外枠太線
  sheet.getRange(1, 1, currentRow - 1, TOTAL_COLS).setBorder(true, true, true, true, null, null, "#2e5c3e", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

  // ===== 未納残件セクション =====
  var mininRows = getMininData();
  if (mininRows.length > 0) {
    currentRow++;
    // セクションヘッダー
    sheet.setRowHeight(currentRow, 22);
    sheet.getRange(currentRow, 1, 1, TOTAL_COLS).merge();
    sheet.getRange(currentRow, 1).setValue("◆ 未納残件（挽回未了）");
    styleRange(currentRow, 1, 1, TOTAL_COLS, {bg: "#b71c1c", fg: "#ffffff", bold: true, size: 11});
    currentRow++;

    // 列ヘッダー
    var mininHdrs = ["品番","顧客納入日","未納数量","初回連絡日","背番号","納品先","挽回予定"];
    sheet.setRowHeight(currentRow, 22);
    sheet.getRange(currentRow, 1, 1, mininHdrs.length).setValues([mininHdrs]);
    styleRange(currentRow, 1, 1, mininHdrs.length, {bg: "#e53935", fg: "#ffffff", bold: true, size: 9, halign: "center", border: true});
    currentRow++;

    // データ行
    mininRows.forEach(function(row, idx) {
      var mininData = [
        row[0] || "", // 品番
        row[1] || "", // 顧客納入日
        row[2] || "", // 未納数量
        row[3] || "", // 初回連絡日
        row[4] || "", // 背番号
        row[5] || "", // 納品先
        row[7] || ""  // 挽回予定
      ];
      var bg = idx % 2 === 0 ? "#fff8f8" : "#ffffff";
      sheet.setRowHeight(currentRow, 22);
      sheet.getRange(currentRow, 1, 1, mininData.length).setValues([mininData]);
      styleRange(currentRow, 1, 1, mininData.length, {bg: bg, fg: "#c62828", size: 9, border: true});
      // 日付列右揃え（B=顧客納入日, D=初回連絡日）
      [2, 4].forEach(function(col) {
        sheet.getRange(currentRow, col).setHorizontalAlignment("right");
      });
      currentRow++;
    });

    // 未納残件外枠
    sheet.getRange(currentRow - mininRows.length - 2, 1, mininRows.length + 2, mininHdrs.length)
      .setBorder(true, true, true, true, null, null, "#b71c1c", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
  }

  // ===== 挽回履歴シート追加（挽回連絡が1件以上ある時のみ） =====
  var hasKaibai = data.sections.some(function(sec) {
    return sec.type === "kaibai" && sec.items && sec.items.length > 0;
  });

  if (hasKaibai) {
    var hankaiSheetSrc = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HANKAI_SHEET_NAME);
    if (hankaiSheetSrc && hankaiSheetSrc.getLastRow() > 1) {
      var hankaiAll = hankaiSheetSrc.getDataRange().getValues();
      var hHdrs     = hankaiAll[0];
      var hRows     = hankaiAll.slice(1);

      // 新しい順にソート（G列=index 6 が挽回連絡日時）
      hRows.sort(function(a, b) {
        var ta = a[6] instanceof Date ? a[6].getTime() : new Date(a[6]).getTime();
        var tb = b[6] instanceof Date ? b[6].getTime() : new Date(b[6]).getTime();
        if (isNaN(ta)) ta = 0;
        if (isNaN(tb)) tb = 0;
        return tb - ta;
      });

      var hkSheet = tmpSS.insertSheet(HANKAI_SHEET_NAME);
      var hCols   = hHdrs.length;

      // ヘッダー
      hkSheet.setRowHeight(1, 24);
      hkSheet.getRange(1, 1, 1, hCols).setValues([hHdrs]);
      hkSheet.getRange(1, 1, 1, hCols)
        .setBackground("#1A5276")
        .setFontColor("#f9fbe7")
        .setFontWeight("bold")
        .setFontSize(10)
        .setHorizontalAlignment("center")
        .setBorder(true, true, true, true, true, true, "#c0c0c0", SpreadsheetApp.BorderStyle.SOLID);

      // データ部
      if (hRows.length > 0) {
        hkSheet.getRange(2, 1, hRows.length, hCols).setValues(hRows);
        for (var hr = 0; hr < hRows.length; hr++) {
          var bgH = hr % 2 === 0 ? "#ffffff" : "#f0f7fc";
          hkSheet.setRowHeight(hr + 2, 22);
          hkSheet.getRange(hr + 2, 1, 1, hCols)
            .setBackground(bgH)
            .setFontSize(9)
            .setBorder(true, true, true, true, true, true, "#c0c0c0", SpreadsheetApp.BorderStyle.SOLID);

          // 日付列右揃え（B=顧客納入日, D=初回連絡日, G=挽回連絡日時, J=出荷日）
          [2, 4, 7, 10].forEach(function(col) {
            hkSheet.getRange(hr + 2, col).setHorizontalAlignment("right");
          });

          // 完了フラグ色分け（K列=11）
          var flagVal = String(hRows[hr][10] || "").trim();
          if (flagVal === "完了") {
            hkSheet.getRange(hr + 2, 11).setFontColor("#1E6B40").setFontWeight("bold");
          } else if (flagVal === "部分挽回") {
            hkSheet.getRange(hr + 2, 11).setFontColor("#E67E22").setFontWeight("bold");
          } else if (flagVal === "完了（過剰）") {
            hkSheet.getRange(hr + 2, 11).setFontColor("#C0392B").setFontWeight("bold");
          }
        }

        // 外枠
        hkSheet.getRange(1, 1, hRows.length + 1, hCols)
          .setBorder(true, true, true, true, null, null, "#1A5276", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);
      }

      // 列幅
      var hWidths = [180, 90, 110, 100, 80, 150, 140, 80, 80, 90, 100, 100, 160, 200];
      hWidths.forEach(function(w, i) { hkSheet.setColumnWidth(i + 1, w); });
    }
  }

  SpreadsheetApp.flush();   // 書き込みを確実に反映
  Utilities.sleep(1500);     // 反映待ち（1.5秒）
  var ssId  = tmpSS.getId();
  var url   = "https://docs.google.com/spreadsheets/d/" + ssId + "/export?format=xlsx";
  var token = ScriptApp.getOAuthToken();
  var resp  = UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + token } });
  var blob  = resp.getBlob().setContentType(
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  DriveApp.getFileById(ssId).setTrashed(true);
  return blob;
}

// ==========================================================
// フォルダ取得 or 作成
// ==========================================================
function getOrCreateFolder(name) {
  var folders = DriveApp.getFoldersByName(name);
  if (folders.hasNext()) return folders.next();
  return DriveApp.createFolder(name);
}