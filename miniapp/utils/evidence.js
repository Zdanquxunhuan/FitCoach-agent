// Keep image data outside reports, so losing the preview never loses the record.
const prefix = "fitcoach_crops_";
function cache(id, evidence, records) {
  try {
    if (records.length > 16) wx.removeStorageSync(prefix + records[16].id);
    if (evidence && JSON.stringify(evidence).length <= 210000) {
      wx.setStorageSync(prefix + id, evidence);
    }
  } catch (_) { /* Optional preview, the report is already saved. */ }
}

function average(report) {
  const times = (report.reps || []).map(r => r.down_s).filter(t => Number.isFinite(t) && t > 0);
  if (!times.length) return null;
  return Math.round(times.reduce((a,b) => a+b,0) * 100 / times.length);
}

function build(reports, images, labels, focus) {
  if (!reports.every(Boolean)) return null;
  const times = reports.map(average);
  const timed = times.every(t => t > 0);
  const delta = times[1] - times[0];
  const bars = timed ? times.map((t,i) => ({
    label:labels[i], value:(t/100).toFixed(2), width:100*t/Math.max(...times)
  })) : [];
  const change = timed && delta ?
    "这次平均回放" + (delta > 0 ? "多用" : "少用") + (Math.abs(delta)/100).toFixed(2) + " 秒" :
    timed ? "两组平均回放用时相同" : "";
  const phases = [];
  if (images.every(e => e && e.frames)) {
    for (const [key,label] of [["peak","发力顶点"],["early","约 0.25 秒"],["halfSecond","约 0.5 秒"],["end","回放结束"]]) {
      const pair = images.map(e => e.frames[key]);
      if (!pair.every(f => f && f.jpeg)) continue;
      if (["early","halfSecond"].includes(key) && Math.abs(pair[0].elapsed-pair[1].elapsed) > .06) continue;
      phases.push({key,label, pair:pair.map((f,i) => ({
        name:labels[i], rep:images[i].rep, elapsed:f.elapsed.toFixed(2),
        time:f.time.toFixed(2), src:"data:image/jpeg;base64," + f.jpeg
      }))});
    }
  }
  const preferred = /顶端|顶部|拉到位/.test(focus) ? ["peak"] :
    /底部|放到底|回到位/.test(focus) ? ["end"] : ["halfSecond","early","end"];
  const active = preferred.find(key => phases.some(p => p.key === key));
  const headline = focus === "离心控制" && change ? change : "";
  return {bars,change,headline,phases,index:Math.max(0, phases.findIndex(p => p.key === active))};
}

function load(ids, result, labels) {
  if (!result || !result.simple || result.simple.blocked || !ids.every(Boolean)) return null;
  const reports = ids.map(id => wx.getStorageSync("analysis_" + id));
  const images = ids.map(id => wx.getStorageSync(prefix + id));
  const first = (result.simple.rows || [])[0];
  return build(reports, images, labels, first ? first.label : "");
}

module.exports = {cache,load,build};
