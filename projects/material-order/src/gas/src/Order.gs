/**
 * Order.gs - 発注送信フロー
 * AppSheet Bot「OnSend」→ Call a script → sendOrder(orderId)
 */

/** 発注ヘッダ+明細+参照マスタをまとめて取得 */
function loadOrder(orderId) {
  const h = Db.findByKey(TBL.ORDER_H, 'order_id', orderId); if (!h) throw new Error('発注なし: ' + orderId);
  h.factory = Db.findByKey(TBL.FACTORY, 'factory_id', h.factory_id) || { factory_id: h.factory_id, factory_name: h.factory_id };
  const mats = {}; Db.readTable(TBL.MATERIAL).forEach(m => mats[m.material_id] = m);
  const cats = {}; Db.readTable(TBL.CATEGORY).forEach(c => cats[c.category_id] = c.name);
  const locs = {}; Db.readTable(TBL.LOCATION).forEach(l => locs[l.location_id] = l.name);
  const lines = Db.filter(TBL.ORDER_L, r => String(r.order_id) === String(orderId))
    .map(l => { const m = mats[l.material_id] || {}; return Object.assign(l, {
      material_name: m.material_name || l.material_id, category: cats[m.category_id] || '', unit: m.unit || '',
      location: locs[l.location_id || m.default_location_id] || '' }); })
    .sort((a, b) => (Util.toDate(a.delivery_date) - Util.toDate(b.delivery_date)) || String(a.material_name).localeCompare(String(b.material_name)));
  return { header: h, lines };
}

/**
 * 送信本体(冪等: 既にpdf_url/gmail_message_idがあれば再実行しない)
 * @param {string} orderId  下書きID(UNIQUEID)または正式ID
 * @return {string} 正式order_id
 */
function sendOrder(orderId) {
  const fn = 'sendOrder';
  let order, lines, officialId = orderId;
  try {
    ({ header: order, lines } = loadOrder(orderId));
    if (order.status !== STATUS.SENT) throw new Error(`status=${order.status}。送信済のみ処理`);
    if (!lines.length) throw new Error('明細0件');
    if (order.gmail_message_id) { console.log('送信済スキップ', orderId); return orderId; }

    // 1) 採番(正式IDでなければ)
    if (!/^ORD-\d{8}-/.test(String(orderId))) {
      officialId = Db.nextOrderId(order.factory_id, Util.toDate(order.sent_at) || new Date());
      Db.updateRow(TBL.ORDER_H, order._row, { order_id: officialId });
      lines.forEach(l => Db.updateRow(TBL.ORDER_L, l._row, { order_id: officialId }));
      Log.audit(order.sent_by, TBL.ORDER_H, officialId, 'Renumber', `from ${orderId}`);
      order.order_id = officialId;
    }
    // 2) PDF
    const pdf = buildPdf(order, lines);
    order.pdf_url = pdf.url;
    Db.updateRow(TBL.ORDER_H, order._row, { pdf_url: pdf.url, updated_at: new Date(), updated_by: 'GAS' });
    // 3) メール
    const msgId = Mail.sendOrder(order, lines, pdf.blob);
    Db.updateRow(TBL.ORDER_H, order._row, { gmail_message_id: msgId || 'sent' });
    Log.audit(order.sent_by, TBL.ORDER_H, officialId, 'Send', `${lines.length}件`);
    // 4) 入荷予定登録(失敗しても送信は確定)
    try { registerPendingArrival(order, lines); }
    catch (e) { Log.error('registerPendingArrival', officialId, '転記エラー', e); }
    return officialId;
  } catch (e) {
    Log.error(fn, officialId, 'SEND', e);
    if (order) Log.send(officialId, getConfig('MAIL_TO', ''), '', '', order.pdf_url, false, String(e), '');
    const who = (order && (order.sent_by || order.created_by)) || '';
    Mail.notify(who, `【送信失敗】発注 ${officialId}`, `発注書の送信に失敗しました。\n\n${e}\n\nAppSheetで内容を確認し、再送信(resendOrder)を実行してください。`);
    throw e;
  }
}

/** 再送(PDF再利用) */
function resendOrder(orderId) {
  const { header: order, lines } = loadOrder(orderId);
  if (order.status !== STATUS.SENT) throw new Error('送信済のみ再送可');
  let blob;
  if (order.pdf_url) {
    const id = String(order.pdf_url).match(/[-\w]{25,}/); if (id) blob = DriveApp.getFileById(id[0]).getBlob();
  }
  if (!blob) { const pdf = buildPdf(order, lines); blob = pdf.blob; order.pdf_url = pdf.url; Db.updateRow(TBL.ORDER_H, order._row, { pdf_url: pdf.url }); }
  const msgId = Mail.sendOrder(order, lines, blob, { resend: true });
  Db.updateRow(TBL.ORDER_H, order._row, { gmail_message_id: msgId || 'resent' });
  Log.audit(Session.getEffectiveUser().getEmail(), TBL.ORDER_H, orderId, 'Resend', '');
  return msgId;
}

/**
 * PDF生成: TPL_発注書(Docs) をコピー→差込→PDF→保存
 * テンプレ差込タグ: {{ORDER_ID}} {{DATE}} {{FACTORY}} {{WEEK_START}} {{CREATED_BY}} {{SENDER_COMPANY}} {{TO_DEPT}} {{LINE_COUNT}} {{TOTAL_QTY}}
 * 明細テンプレ行(表内1行): {{L_NO}} {{L_NAME}} {{L_CAT}} {{L_LOC}} {{L_DATE}} {{L_QTY}} {{L_UNIT}} {{L_NOTE}}
 */
function buildPdf(order, lines) {
  const tplId = getConfig('PDF_TEMPLATE_ID'); const folderId = getConfig('PDF_FOLDER_ID');
  if (!tplId || !folderId) throw new Error('M_Config PDF_TEMPLATE_ID / PDF_FOLDER_ID 未設定');
  const sentAt = Util.toDate(order.sent_at) || new Date();
  const folder = ensureFolder(DriveApp.getFolderById(folderId), [Util.fmtDate(sentAt, 'yyyy'), Util.fmtDate(sentAt, 'MM')]);
  const name = `${order.order_id}`;
  const copy = DriveApp.getFileById(tplId).makeCopy(name + '_tmp', folder);
  const doc = DocumentApp.openById(copy.getId()); const body = doc.getBody();
  const totalQty = lines.reduce((a, l) => a + Number(l.quantity || 0), 0);
  const map = {
    ORDER_ID: order.order_id, DATE: Util.fmtDate(sentAt), FACTORY: order.factory.factory_name,
    WEEK_START: Util.fmtDate(order.week_start), CREATED_BY: userName(order.sent_by || order.created_by),
    SENDER_COMPANY: getConfig('SENDER_COMPANY', ''), TO_DEPT: getConfig('MAIL_TO_DEPT', '本社管理課'),
    LINE_COUNT: lines.length, TOTAL_QTY: totalQty
  };
  Object.keys(map).forEach(k => body.replaceText(`\\{\\{${k}\\}\\}`, String(map[k])));

  // 明細表: {{L_NO}} を含む行をテンプレ行として複製
  const tables = body.getTables(); let done = false;
  for (let t = 0; t < tables.length && !done; t++) {
    const table = tables[t];
    for (let r = 0; r < table.getNumRows(); r++) {
      const row = table.getRow(r);
      if (row.getText().indexOf('{{L_NO}}') < 0) continue;
      lines.forEach((l, i) => {
        const nr = table.appendTableRow(row.copy());
        const lm = { L_NO: i + 1, L_NAME: l.material_name, L_CAT: l.category, L_LOC: l.location,
          L_DATE: Util.fmtDate(Util.toDate(l.delivery_date), 'MM/dd'), L_QTY: l.quantity, L_UNIT: l.unit, L_NOTE: l.note || '' };
        for (let c = 0; c < nr.getNumCells(); c++) Object.keys(lm).forEach(k => nr.getCell(c).replaceText(`\\{\\{${k}\\}\\}`, String(lm[k])));
      });
      table.removeRow(r); done = true; break;
    }
  }
  if (!done) throw new Error('テンプレに {{L_NO}} 行がありません');
  doc.saveAndClose();
  const blob = DriveApp.getFileById(copy.getId()).getAs('application/pdf').setName(name + '.pdf');
  const pdf = folder.createFile(blob);
  pdf.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
  copy.setTrashed(true);
  return { url: pdf.getUrl(), blob: pdf.getBlob(), fileId: pdf.getId() };
}

/** 各明細→T_StockTxn(入荷予定) */
function registerPendingArrival(order, lines) {
  const now = new Date();
  const rows = lines.map(l => ({
    txn_id: Util.uuid(), material_id: l.material_id, factory_id: order.factory_id,
    txn_date: Util.toDate(l.delivery_date), txn_type: TXN.PENDING, quantity: Number(l.quantity), sign: 1,
    order_line_id: l.line_id, status: TXN_STATUS.ACTIVE, created_by: 'GAS', created_at: now
  }));
  Db.appendRows(TBL.STOCK_TXN, rows);
  Log.audit('GAS', TBL.STOCK_TXN, order.order_id, 'Add', `入荷予定 ${rows.length}件`);
}

function ensureFolder(root, path) { let f = root; path.forEach(n => { const it = f.getFoldersByName(n); f = it.hasNext() ? it.next() : f.createFolder(n); }); return f; }
function userName(email) { const u = email ? Db.findByKey(TBL.USER, 'email', email) : null; return u ? u.name : (email || ''); }

/* ===== 手動テスト用 ===== */
function TEST_sendOrder() {
  const id = PropertiesService.getScriptProperties().getProperty('TEST_ORDER_ID');
  if (!id) throw new Error('スクリプトプロパティ TEST_ORDER_ID を設定');
  console.log('result:', sendOrder(id));
}
function TEST_buildPdfOnly() {
  const id = PropertiesService.getScriptProperties().getProperty('TEST_ORDER_ID');
  const { header, lines } = loadOrder(id); console.log(buildPdf(header, lines).url);
}
