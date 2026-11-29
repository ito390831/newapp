/** Log.gs - 監査/エラー/送信ログ */
const Log = {
  audit(user, table, key, action, detail) {
    try { Db.appendRow(TBL.AUDIT, { log_id: Util.uuid(), at: new Date(), user: user || Session.getEffectiveUser().getEmail(), table, key, action, detail: String(detail || '').slice(0, 500) }); }
    catch (e) { console.error('audit失敗', e); }
  },
  error(fn, refId, type, err) {
    const msg = (err && err.stack) ? err.stack : String(err);
    console.error(`[${fn}] ${refId} ${type}: ${msg}`);
    try { Db.appendRow(TBL.ERROR, { log_id: Util.uuid(), at: new Date(), function: fn, ref_id: refId, error_type: type, message: msg.slice(0, 1000), resolved: false }); }
    catch (e) { console.error('L_Error書込失敗', e); }
  },
  send(orderId, to, cc, subject, pdfUrl, ok, errMsg, msgId) {
    try { Db.appendRow(TBL.SEND_LOG, { log_id: Util.uuid(), order_id: orderId, sent_at: new Date(), to, cc, subject, pdf_url: pdfUrl || '', result: ok ? 'OK' : 'NG', error_msg: errMsg || '', message_id: msgId || '' }); }
    catch (e) { console.error('L_SendLog書込失敗', e); }
  }
};
