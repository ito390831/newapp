/**
 * Config.gs - M_Config 読取(キャッシュ付き)・定数
 * 前提: このスクリプトは DB_MaterialOrder に「コンテナバインド」されている
 */
const TBL = {
  FACTORY: 'M_Factory', MATERIAL: 'M_Material', CATEGORY: 'M_Category', LOCATION: 'M_Location',
  SUPPLIER: 'M_Supplier', HOLIDAY: 'M_Holiday', CONFIG: 'M_Config', USER: 'M_User',
  ORDER_H: 'T_OrderHeader', ORDER_L: 'T_OrderLine', STOCK_TXN: 'T_StockTxn', STOCK_SNAP: 'T_StockSnapshot',
  SEND_LOG: 'L_SendLog', AUDIT: 'L_Audit', ERROR: 'L_Error'
};
const STATUS = { DRAFT: '下書き', SENT: '送信済', RECEIVED: '受領済', RETURNED: '差戻し', CANCELED: '取消' };
const TXN = { PENDING: '入荷予定', IN: '入庫', OUT: '出庫', ADJ: '棚卸調整' };
const TXN_STATUS = { ACTIVE: '有効', CANCELED: '取消', FIXED: '確定済' };
const CACHE_SEC = 300;

/** M_Config を {key: value} で返す(5分キャッシュ) */
function getConfigMap() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('M_Config');
  if (hit) return JSON.parse(hit);
  const rows = Db.readTable(TBL.CONFIG);
  const map = {};
  rows.forEach(r => { map[String(r.config_key).trim()] = r.config_value; });
  cache.put('M_Config', JSON.stringify(map), CACHE_SEC);
  return map;
}
function getConfig(key, dflt) {
  const v = getConfigMap()[key];
  return (v === undefined || v === null || v === '') ? dflt : v;
}
function getConfigNum(key, dflt) { const n = Number(getConfig(key, dflt)); return isNaN(n) ? dflt : n; }
function clearConfigCache() { CacheService.getScriptCache().remove('M_Config'); }
