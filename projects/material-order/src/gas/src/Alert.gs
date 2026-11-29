/** Alert.gs - 通知系(#6: 未受領リマインド。#8で要発注/締切警告を追加) */

/** F-404: 送信後 RECEIVE_REMIND_HOURS 経過かつ未受領 → 本社+担当へリマインド(1件につき1日1回) */
function remindUnreceived() {
  const hours = getConfigNum('RECEIVE_REMIND_HOURS', 24);
  const now = new Date(); const limit = new Date(now.getTime() - hours * 3600 * 1000);
  const today = Util.ymd(now);
  const targets = Db.filter(TBL.ORDER_H, r => r.status === STATUS.SENT && Util.toDate(r.sent_at) && Util.toDate(r.sent_at) < limit
    && (!r.remind_at || Util.ymd(Util.toDate(r.remind_at)) !== today));
  if (!targets.length) { console.log('未受領なし'); return 0; }
  const factories = {}; Db.readTable(TBL.FACTORY).forEach(f => factories[f.factory_id] = f);
  const lines = targets.map(r => `- ${r.order_id} / ${(factories[r.factory_id] || {}).factory_name || r.factory_id} / 送信 ${Util.fmtDate(Util.toDate(r.sent_at), 'MM/dd HH:mm')} / 担当 ${r.sent_by}`);
  const body = `以下の発注書が送信後${hours}時間を経過しても受領確認されていません。\n\n${lines.join('\n')}\n\n${getConfig('APPSHEET_RECEIVE_URL', '')}`;
  Mail.notify(getConfig('MAIL_TO'), `【未受領】発注書 ${targets.length}件`, body);
  const byUser = {}; targets.forEach(r => { (byUser[r.sent_by] = byUser[r.sent_by] || []).push(r.order_id); });
  Object.keys(byUser).forEach(u => Mail.notify(u, `【未受領】あなたの発注 ${byUser[u].length}件`, `本社で未受領です:\n${byUser[u].join('\n')}\n必要なら本社管理課へ確認してください。`));
  targets.forEach(r => Db.updateRow(TBL.ORDER_H, r._row, { remind_at: now }));
  Log.audit('GAS', TBL.ORDER_H, '', 'Remind', `${targets.length}件`);
  return targets.length;
}
