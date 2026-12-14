const listKey = "fitcoach_records";
const jobsKey = "fitcoach_jobs";

function stamp(time) {
  if (!time) return "历史记录";
  const d = new Date(time);
  const two = n => ("0" + n).slice(-2);
  return (d.getMonth()+1) + " 月 " + d.getDate() + " 日 " + two(d.getHours()) + ":" + two(d.getMinutes());
}

function records() {
  const items = wx.getStorageSync(listKey);
  if (items) return items;
  const last = wx.getStorageSync("lastReport");
  if (last && last.analysis_id && last.report) return save(last, 0);
  return [];
}

function save(data, time = Date.now()) {
  const id = data.analysis_id;
  const items = time ? records() : [];
  if (items.some(x => x.id === id)) return items;
  items.unshift({ id, action: data.action, name: data.report.action_name, date: stamp(time),
    seconds: Math.round((data.video || {}).duration_s || 0), reps: data.rep_count });
  const {evidence, ...report} = data;
  wx.setStorageSync("analysis_" + id, report);
  wx.setStorageSync(listKey, items);
  require("./evidence").cache(id, evidence, items);
  return items;
}

function get(id) {
  return wx.getStorageSync("analysis_" + id);
}

function jobs() {
  const legacy = wx.getStorageSync("fitcoach_challenge");
  return wx.getStorageSync(jobsKey) || (legacy && legacy.goals && legacy.goals.length ? [legacy] : []);
}

function put(job) {
  const rest = jobs().filter(j => j.baselineId !== job.baselineId);
  wx.setStorageSync(jobsKey, [job, ...rest]);
}

function start(data) {
  records();
  const existing = jobs().find(j => {
    if (j.action !== data.action || !j.goals.some(g => !g.done)) return false;
    const base = get(j.baselineId);
    return !data.engine || (base && base.engine && base.engine.version === data.engine.version &&
      base.engine.model === data.engine.model);
  });
  if (existing) return existing;
  const prior = jobs().find(j => j.baselineId === data.analysis_id);
  if (prior) return prior;
  const goals = (data.report.checks || []).filter(c => ["待改善","轻微问题","较好"].includes(c.grade))
    .sort((a,b) => Number(a.grade === "较好") - Number(b.grade === "较好"))
    .slice(0,3).map(c => ({label:c.label, text:c.detail, done:false}));
  if (!goals.length) return null;
  const job = {action:data.action, actionName:data.report.action_name, baselineId:data.analysis_id, goals};
  put(job);
  return job;
}

// The server only keeps IDs for an hour. Mirror service/compare.py for expired pairs.
function localCompare(a,b) {
  const score = {"良好":3,"较好":2,"待改善":1,"轻微问题":1};
  const engine = x => [x.engine && x.engine.version,x.engine && x.engine.model].join("/");
  const comparable = engine(a) === engine(b) && !a.report.warning && !b.report.warning &&
    !(a.video && b.video && a.video.md5 && a.video.md5 === b.video.md5) &&
    a.quality && b.quality && a.quality.side === b.quality.side && a.action === b.action && [a,b].every(x => x.rep_count > 0 && x.quality && x.quality.visibility >= 0.6);
  const dimensions = [];
  for (const c of a.report.checks) {
    const d = b.report.checks.find(x => x.label === c.label);
    if (!d) continue;
    const diff = score[d.grade] - score[c.grade];
    dimensions.push({label:c.label,before:c.grade,after:d.grade,
      verdict: !comparable || isNaN(diff) ? "待确认" : diff > 0 ? "改善" : diff < 0 ? "退步" : "保持"});
  }
  if (comparable && b.report.checks.some(c => c.display)) {
    const rows = b.report.checks.filter(c => c.display).map(c => {
      const first = a.report.checks.find(x => x.label === c.label);
      return {label:c.label,before:(first && first.display) || "待确认",after:c.display};
    });
    return {action_name:b.report.action_name,dimensions,counts:{improved:0},comparability:{comparable},
      simple:{blocked:false,measured:true,lead:"对照发力与回放时长，不评优劣",rows,cue:""}};
  }
  const improved = dimensions.filter(d => d.verdict === "改善").length;
  const summary = comparable ? "按历史报告对比，" + improved + " 项改善" : "请检查动作、视频是否重复、可见侧及分析版本是否一致";
  return {action_name:b.report.action_name,summary,dimensions,counts:{improved},comparability:{comparable},
    keyframes:{before:a.keyframes,after:b.keyframes},
    simple:{blocked:!comparable,lead:summary,rows:dimensions,cue:((b.report.issues || [])[0] || {}).advice || ""}};
}

async function compare(before, after) {
  const base = await getApp().resolveApiBase();
  return new Promise((resolve,reject) => wx.request({
    url:base+"/api/v1/compare_ids", method:"POST",
    header:{"Content-Type":"application/json","bypass-tunnel-reminder":"true"},
    data:{before_id:before,after_id:after},
    success(r) {
      if (r.statusCode === 200 && r.data && r.data.simple) return resolve(r.data);
      if (r.statusCode === 404) {
        try {
          const a = get(before), b = get(after);
          if (a && b) return resolve(localCompare(a,b));
        } catch (_) {
          return reject(new Error("历史报告不完整，请重新选择记录"));
        }
        return reject(new Error("未找到两份完整报告，请重新选择记录"));
      }
      reject(new Error((r.data && r.data.detail) || "对比失败，请稍后再试"));
    },
    fail:e => reject(new Error(e.errMsg || "网络异常"))
  }));
}

module.exports = {records,save,get,jobs,put,start,compare,stamp};
