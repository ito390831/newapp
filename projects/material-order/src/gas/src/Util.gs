/** Util.gs - 汎用関数 */
const Util = {
  /** 材料名正規化(migrate_v11_to_sheets.py norm_name と同一仕様) */
  normalizeName(s) { return String(s == null ? '' : s).replace(/\u3000/g, ' ').replace(/ {2,}/g, ' ').trim(); },
  fmtDate(d, f) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Tokyo', f || 'yyyy/MM/dd') : String(d || ''); },
  toDate(v) { if (v instanceof Date) return v; const d = new Date(v); return isNaN(d) ? null : d; },
  addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; },
  ymd(d) { return Utilities.formatDate(d, 'Asia/Tokyo', 'yyyyMMdd'); },
  uuid() { return Utilities.getUuid(); },

  /** 休日セット(yyyyMMdd) */
  holidaySet() {
    const c = CacheService.getScriptCache(); const hit = c.get('holidays'); if (hit) return new Set(JSON.parse(hit));
    const set = Db.readTable(TBL.HOLIDAY).map(r => Util.toDate(r.holiday_date)).filter(Boolean).map(Util.ymd);
    c.put('holidays', JSON.stringify(set), CACHE_SEC); return new Set(set);
  },
  isBusinessDay(d) { const w = d.getDay(); return w !== 0 && w !== 6 && !Util.holidaySet().has(Util.ymd(d)); },
  /** 当日が営業日ならそのまま、休日なら翌営業日 */
  nextBusinessDay(d) { let x = new Date(d); while (!Util.isBusinessDay(x)) x = Util.addDays(x, 1); return x; },

  /** 未受領期限などの営業日加算 */
  addBusinessDays(d, n) { let x = new Date(d); let k = 0; while (k < n) { x = Util.addDays(x, 1); if (Util.isBusinessDay(x)) k++; } return x; },

  /** {TAG} 置換 */
  fill(tpl, map) { return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (map[k] !== undefined ? map[k] : m)); }
};
