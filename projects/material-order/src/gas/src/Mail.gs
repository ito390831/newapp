/** Mail.gs - Gmail送信 */
const Mail = {
  /** 発注書メール送信。戻り: Gmail message id */
  sendOrder(order, lines, pdfBlob, opts) {
    opts = opts || {};
    const to = getConfig('MAIL_TO'); if (!to) throw new Error('M_Config.MAIL_TO 未設定');
    const cc = [getConfig('MAIL_CC_DEFAULT', ''), order.factory.cc_emails || ''].filter(Boolean).join(',');
    const subjMap = { DATE: Util.fmtDate(new Date()), FACTORY: order.factory.factory_name, ORDER_ID: order.order_id };
    let subject = Util.fill(getConfig('MAIL_SUBJECT_TPL', '【材料発注】{DATE} {FACTORY}'), subjMap);
    if (opts.resend) subject = '【再送】' + subject;
    const body = [
      `${getConfig('MAIL_TO_DEPT', '本社管理課')} 御中`, '',
      `${order.factory.factory_name} の材料発注書を送付します。`, '',
      `発注No : ${order.order_id}`, `対象週 : ${Util.fmtDate(order.week_start)} 週`,
      `明細数 : ${lines.length} 件 / 合計数量 : ${lines.reduce((a, l) => a + Number(l.quantity || 0), 0)}`, '',
      `発注書PDF: ${order.pdf_url || '(添付)'}`,
      getConfig('APPSHEET_RECEIVE_URL') ? `受領確認: ${getConfig('APPSHEET_RECEIVE_URL')}` : '', '',
      `担当: ${order.sent_by || order.created_by}`, '', `${getConfig('SENDER_COMPANY', '')}`
    ].join('\n');
    GmailApp.sendEmail(to, subject, body, {
      cc: cc || undefined, attachments: [pdfBlob], name: getConfig('SENDER_COMPANY', 'MaterialOrder'),
      replyTo: order.sent_by || order.created_by || undefined
    });
    // 直近送信メッセージから message_id 取得(ベストエフォート)
    let msgId = '';
    try { const th = GmailApp.search(`in:sent subject:"${subject}" newer_than:1d`, 0, 1); if (th.length) { const ms = th[0].getMessages(); msgId = ms[ms.length - 1].getId(); } } catch (e) { }
    Log.send(order.order_id, to, cc, subject, order.pdf_url, true, '', msgId);
    return msgId;
  },
  /** 汎用通知 */
  notify(to, subject, body) {
    if (!to) return;
    try { GmailApp.sendEmail(to, subject, body, { name: getConfig('SENDER_COMPANY', 'MaterialOrder') }); }
    catch (e) { Log.error('Mail.notify', to, 'MAIL', e); }
  }
};
