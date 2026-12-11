const app = getApp();
const COMPRESS = { bitrate: 600, fps: 20, resolution: 0.4 };
const CHALLENGE_KEY = "fitcoach_challenge";

function compress(path) {
  return new Promise((resolve) => {
    if (!wx.compressVideo) return resolve(path);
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

function upload(path, action) {
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: app.getApiBase() + "/api/v1/analyses",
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

Page({
  data: {
    challenge: null,
    hasChallenge: false,
    busy: false,
    step: "",
    error: "",
    result: null,
    percent: 0,
    doneCount: 0,
    total: 0,
    percentDone: 0,
  },

  onShow() {
    this.loadChallenge();
  },

  loadChallenge() {
    const saved = wx.getStorageSync(CHALLENGE_KEY);
    if (saved && saved.goals && saved.goals.length) {
      this.setData({ challenge: saved, hasChallenge: true }, () => this.refreshProgress(saved));
      return;
    }
    // 没有挑战：尝试用最近一次分析建立
    const last = wx.getStorageSync("lastReport");
    if (last && last.report) {
      const goals = (last.report.checks || [])
        .filter((c) => c.grade === "待改善")
        .slice(0, 3)
        .map((c) => ({ label: c.label, text: c.detail, done: false }));
      if (goals.length) {
        const ch = {
          action: last.action,
          actionName: last.report.action_name,
          baselineId: last.analysis_id,
          goals,
        };
        wx.setStorageSync(CHALLENGE_KEY, ch);
        this.setData({ challenge: ch, hasChallenge: true }, () => this.refreshProgress(ch));
        return;
      }
    }
    this.setData({ challenge: null, hasChallenge: false });
  },

  refreshProgress(ch) {
    const total = ch.goals.length;
    const done = ch.goals.filter((g) => g.done).length;
    this.setData({ doneCount: done, total, percentDone: total ? Math.round((done / total) * 100) : 0 });
  },

  startFromLast() {
    // 清掉旧挑战，用最新一次分析重建
    wx.removeStorageSync(CHALLENGE_KEY);
    this.setData({ result: null });
    this.loadChallenge();
    if (!this.data.hasChallenge) {
      this.setData({ error: "还没有可用的分析记录。先在首页做一次动作分析，回来就能建立挑战。" });
    }
  },

  submit() {
    const ch = this.data.challenge;
    if (!ch) return;
    wx.chooseMedia({
      count: 1,
      mediaType: ["video"],
      sourceType: ["album", "camera"],
      maxDuration: 60,
      camera: "back",
      success: (res) => {
        const f = res.tempFiles[0];
        if (!f) return;
        this.runVerify(f.tempFilePath);
      },
      fail: () => {},
    });
  },

  async runVerify(path) {
    const ch = this.data.challenge;
    this.setData({ busy: true, error: "", result: null, step: "压缩视频…", percent: 10 });

    try {
      const p = await compress(path);
      this.setData({ step: "上传最新表现…", percent: 40 });
      const report = await upload(p, ch.action);

      this.setData({ step: "验收中…", percent: 80 });
      const cmp = await new Promise((resolve, reject) => {
        wx.request({
          url: app.getApiBase() + "/api/v1/compare_ids",
          method: "POST",
          header: { "Content-Type": "application/json", "bypass-tunnel-reminder": "true" },
          data: { before_id: ch.baselineId, after_id: report.analysis_id },
          timeout: 60000,
          success: (r) => {
            if (r.statusCode !== 200) {
              return reject(new Error((r.data && r.data.detail) || "验收失败（" + r.statusCode + "）"));
            }
            resolve(r.data);
          },
          fail: (err) => reject(new Error((err && err.errMsg) || "验收请求失败")),
        });
      });

      // 按目标逐条判定：该维度「改善」即视为达成
      const byLabel = {};
      (cmp.dimensions || []).forEach((d) => {
        byLabel[d.label] = d;
      });
      const goals = ch.goals.map((g) => {
        const d = byLabel[g.label];
        const done = !!(d && d.verdict === "改善");
        return Object.assign({}, g, {
          done,
          before: d ? d.before_value || d.before : "",
          after: d ? d.after_value || d.after : "",
          verdict: d ? d.verdict : "待确认",
        });
      });
      const updated = Object.assign({}, ch, { goals, lastCompared: report.analysis_id });
      wx.setStorageSync(CHALLENGE_KEY, updated);

      const stillOpen = goals.filter((g) => !g.done).length;
      const status = stillOpen === 0 ? "done" : cmp.comparability && cmp.comparability.comparable ? "ongoing" : "unknown";

      this.setData({
        busy: false,
        percent: 100,
        step: "",
        challenge: updated,
        result: { status, goals, nextGoal: cmp.next_goal, summary: cmp.summary },
      });
      this.refreshProgress(updated);
    } catch (err) {
      this.setData({ busy: false, percent: 0, step: "", error: err.message || String(err) });
    }
  },

  resetChallenge() {
    wx.removeStorageSync(CHALLENGE_KEY);
    this.setData({ challenge: null, hasChallenge: false, result: null, error: "" });
    this.loadChallenge();
  },

  goHome() {\n    wx.navigateBack({ fail: () => wx.redirectTo({ url: "/pages/index/index" }) });\n  },\n\n  goCompare() {
    wx.navigateTo({ url: "/pages/compare/compare" });
  },
});