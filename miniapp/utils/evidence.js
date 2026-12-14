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
      if (!pair.every(f => f && typeof f.jpeg === "string" && f.jpeg && Number.isFinite(f.elapsed) && Number.isFinite(f.time))) continue;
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

// Keep all other JPEGs out of the page data bridge, even while zooming.
function show(page, ids, result, labels) {
  page._phases = [];
  try {
    const model = load(ids,result,labels);
    if (!model) return;
    page._phases = model.phases;
    const phases = model.phases.map(({key,label}) => ({key,label}));
    const pair = (model.phases[model.index] || {}).pair || [];
    page.setData({evidence:{...model,phases,pair,zoom:null}});
  } catch (err) {
    console.warn("关键帧读取失败，保留对比结果", err.message);
  }
}

const handlers = {
  evSelect(e) {
    const index = Number(e.currentTarget.dataset.index);
    const phase = this._phases && this._phases[index];
    if (phase) this.setData({"evidence.index":index,"evidence.pair":phase.pair});
  },
  evEnlarge(e) {
    const pair = this.data.evidence && this.data.evidence.pair;
    const shot = pair && pair[Number(e.currentTarget.dataset.index)];
    if (shot) this.setData({"evidence.zoom":shot});
  },
  evClose() { this.setData({"evidence.zoom":null}); },
  evUnavailable() {
    if (this.data.evidence) this.setData({"evidence.pair":[],"evidence.zoom":null});
  }
};

module.exports = {cache,load,build,show,handlers};
