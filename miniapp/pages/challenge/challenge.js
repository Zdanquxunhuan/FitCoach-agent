const evidence = require("../../utils/evidence");
const app = getApp();
const COMPRESS = { bitrate: 420, fps: 18, resolution: 0.38 };
const history = require("../../utils/history");

function compress(path, size) {
  return new Promise((resolve) => {
    if (!wx.compressVideo || (size > 0 && size <= 2 * 1024 * 1024)) return resolve(path);
    wx.compressVideo({
      src: path,
      quality: "medium",
      bitrate: COMPRESS.bitrate,
      fps: COMPRESS.fps,
      resolution: COMPRESS.resolution,
      success: (r) => resolve(r.tempFilePath || path),
      fail: () => resolve(path),
    });
  });
}

async function upload(path, action) {
  const base = await app.resolveApiBase();
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: base + "/api/v1/analyses",
      filePath: path,
      name: "file",
      header: { "bypass-tunnel-reminder": "true" },
      formData: { action },
      timeout: 120000,
      success: (res) => {
        let data = null;
        try {
          data = JSON.parse(res.data);
        } catch (e) {}
        if (res.statusCode !== 200 || !data) {
          return reject(new Error((data && data.detail) || "服务返回了 " + res.statusCode));
        }
        resolve(data);
      },
      fail: (err) => reject(new Error((err && err.errMsg) || "上传失败")),
    });
  });
}

const prompts = {
  "躯干稳定性":"拉动时稳住上身", "手肘稳定性":"保持上臂稳定",
  "顶部动作幅度":"弯举到顶再放下", "底部动作幅度":"充分伸展手臂",
  "放到底幅度":"手臂充分伸展再拉", "离心控制":"放慢回放速度",
  "打开幅度":"双臂向两侧充分打开", "回位幅度":"控制双臂回到起点"
};

function describe(job) {
  const goals = job.goals.map(g => ({...g, title:g.label === "拉到位幅度"
    ? (job.action === "row" ? "把手柄拉近腹部" : "把手柄拉到上胸")
    : prompts[g.label] || g.label}));
  const next = goals.find(g => !g.done);
  return {...job, goals, next: next ? next.title : "", finished: !next,
    count:job.goals.filter(g => g.done).length};
}

Page({
  ...evidence.handlers,
  data: {done:false, busy:false, error:"", id:"", review:false},

  onLoad(q) {
    this.setData({id:q.id || "",review:!!q.review,done:q.done === "1"});
    if (q.id) wx.setNavigationBarTitle({title:q.review ? "挑战复盘" : "挑战详情"});
  },

  onShow() {
    history.records();
    const jobs = history.jobs().map(describe);
    if (!this.data.id) {
      const completed = jobs.filter(j => j.finished).length;
      this.setData({jobs:jobs.filter(j => j.finished === this.data.done),completed,active:jobs.length-completed});
      return;
    }
    const challenge = jobs.find(j => j.baselineId === this.data.id);
    if (!challenge) return wx.navigateBack();
    const result = challenge.result || null;
    const baseline = history.get(challenge.baselineId);
    const legacy = !baseline || !baseline.engine || baseline.engine.version === "0.2.0";
    this.setData({challenge,result,legacy,evidence:null}, () => {
      if (this.data.review) evidence.show(this,[challenge.baselineId,challenge.lastCompared],
        result, ["起始","最近"]);
    });
  },

  filter(e) {
    this.setData({done:e.currentTarget.dataset.done === "1"});
    this.onShow();
  },

  detail() {
    wx.navigateBack();
  },

  review() {
    wx.navigateTo({url:"/pages/challenge/challenge?id="+this.data.id+"&review=1"});
  },

  all() {
    wx.reLaunch({url:"/pages/challenge/challenge?done="+(this.data.challenge.finished ? 1 : 0)});
  },

  restart() {
    const job = this.data.challenge;
    wx.showModal({
      title:"结束旧挑战？",
      content:"结束后可从训练记录选择新报告重新建立挑战。原训练报告会保留。",
      success:r => {
        if (!r.confirm) return;
        wx.setStorageSync("fitcoach_jobs",history.jobs().filter(x => x.baselineId !== job.baselineId));
        wx.reLaunch({url:"/pages/records/records"});
      }
    });
  },

  submit() {
    const ch = this.data.challenge;
    if (!ch || ch.finished || this.data.busy) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ["video"],
      sourceType: ["album", "camera"],
      maxDuration: 30,
      camera: "back",
      success: (res) => {
        const f = res.tempFiles[0];
        if (!f) return;
        if (f.duration > 30) return this.setData({error:"请将视频剪到 30 秒以内"});
        wx.showModal({
          title:ch.actionName,content:"提交这段视频并与挑战开始时的表现对比？",
          confirmText:"提交复盘",cancelText:"重新选择",
          success:r => { if (r.confirm) this.runVerify(f.tempFilePath, f.size); else if (r.cancel) this.submit(); }
        });
      },
      fail: () => {},
    });
  },

  async runVerify(path, size) {
    const ch = this.data.challenge;
    this.setData({ busy: true, error: "", step: "压缩视频…", percent: 10 });

    try {
      const p = await compress(path, size);
      this.setData({ step: "上传最新表现…", percent: 40 });
      const report = await upload(p, ch.action);

      this.setData({ step: "验收中…", percent: 80 });
      history.save(report);
      const cmp = await history.compare(ch.baselineId,report.analysis_id);
      const blocked = cmp.simple.blocked || !cmp.comparability.comparable;
      const goals = ch.goals.map(g => {
        const d = cmp.dimensions.find(x => x.label === g.label);
        if (blocked || !d || d.verdict === "待确认") return {...g,change:"本次待确认"};
        return {...g, done:g.done || d.verdict === "改善",
          change:(d.before_value || d.before_grade || d.before)+" → "+(d.after_value || d.after_grade || d.after)};
      });
      const result = {simple:cmp.simple,summary:blocked ? "" : cmp.summary,keyframes:cmp.keyframes || {}};
      const updated = {action:ch.action,actionName:ch.actionName,baselineId:ch.baselineId,
        lastCompared:report.analysis_id,date:history.stamp(Date.now()),goals,result};
      history.put(updated);
      this.setData({busy:false,challenge:describe(updated),result});
      if (getCurrentPages().slice(-1)[0] === this) this.review();
    } catch (err) {
      this.setData({busy:false,error:err.message || String(err)});
    }
  }
});
