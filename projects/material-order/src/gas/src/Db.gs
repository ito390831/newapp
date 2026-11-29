/**
 * Db.gs - シートアクセス共通。1行目=列名。行は {列名: 値} オブジェクトで扱う
 */
const Db = (() => {
  const ss = () => SpreadsheetApp.getActiveSpreadsheet();
  const sheet = name => { const s = ss().getSheetByName(name); if (!s) throw new Error('シートなし: ' + name); return s; };

  function headers(name) { return sheet(name).getRange(1, 1, 1, sheet(name).getLastColumn()).getValues()[0].map(String); }

  /** 全行を配列オブジェクトで返す。_row に実行番号(2始まり)を持つ */
  function readTable(name) {
    const s = sheet(name); const last = s.getLastRow();
    if (last < 2) return [];
    const vals = s.getRange(1, 1, last, s.getLastColumn()).getValues();
    const hdr = vals[0].map(String);
    return vals.slice(1).map((r, i) => { const o = { _row: i + 2 }; hdr.forEach((h, j) => o[h] = r[j]); return o; });
  }
  function findByKey(name, keyCol, keyVal) { return readTable(name).find(r => String(r[keyCol]) === String(keyVal)) || null; }
  function filter(name, pred) { return readTable(name).filter(pred); }

  /** 指定行の複数列を更新 */
  function updateRow(name, rowNum, obj) {
    const s = sheet(name); const hdr = headers(name);
    Object.keys(obj).forEach(k => { const c = hdr.indexOf(k); if (c < 0) throw new Error(`列なし ${name}.${k}`); s.getRange(rowNum, c + 1).setValue(obj[k]); });
  }
  function updateByKey(name, keyCol, keyVal, obj) {
    const r = findByKey(name, keyCol, keyVal); if (!r) throw new Error(`行なし ${name}.${keyCol}=${keyVal}`);
    updateRow(name, r._row, obj); return r._row;
  }
  /** 列名→値のオブジェクトで追記 */
  function appendRow(name, obj) {
    const s = sheet(name); const hdr = headers(name);
    s.appendRow(hdr.map(h => obj[h] === undefined ? '' : obj[h]));
    return s.getLastRow();
  }
  function appendRows(name, objs) { objs.forEach(o => appendRow(name, o)); }

  /** 発注ID採番: ORD-YYYYMMDD-{FACT}-NNN */
  function nextOrderId(factoryId, date) {
    const ymd = Utilities.formatDate(date || new Date(), 'Asia/Tokyo', 'yyyyMMdd');
    const prefix = `ORD-${ymd}-${factoryId}-`;
    const lock = LockService.getScriptLock(); lock.waitLock(10000);
    try {
      const n = readTable(TBL.ORDER_H).filter(r => String(r.order_id).startsWith(prefix)).length + 1;
      return prefix + String(n).padStart(3, '0');
    } finally { lock.releaseLock(); }
  }
  return { sheet, headers, readTable, findByKey, filter, updateRow, updateByKey, appendRow, appendRows, nextOrderId };
})();
