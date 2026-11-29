/** Triggers.gs - 時間トリガー登録(#7以降で関数を追加) */
const TRIGGERS = [
  { fn: 'remindUnreceived',    everyHours: 1 },  // #6 F-404
  // { fn: 'refreshAllSnapshots', hour: 5 },   // #7
  // { fn: 'notifyNeedOrder',     hour: 6 },   // #8
  // { fn: 'dailyBackup',         hour: 2 },   // #10
];
function installTriggers() {
  removeTriggers();
  TRIGGERS.forEach(t => {
    const b = ScriptApp.newTrigger(t.fn).timeBased();
    (t.everyHours ? b.everyHours(t.everyHours) : b.everyDays(1).atHour(t.hour).inTimezone('Asia/Tokyo')).create();
  });
  console.log('installed', TRIGGERS.map(t => t.fn));
}
function removeTriggers() { ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t)); }
