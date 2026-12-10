const GRADE_CLASS = {
    良好: "g-good",
    较好: "g-ok",
    待改善: "g-bad",
    轻微问题: "g-minor",
    待确认: "g-unknown",
  };

  Page({
  data: {
    r: null,
    checks: [],
    issues: [],
    timeline: [],
    strengths: [],
    limitations: [],
    tempo: [],
  },

  onLoad() {
    const payload = wx.getStorageSync("lastReport");
    if (!payload || !payload.report) {
      wx.redirectTo({ url: "/pages/index/index" });
      return;
    }
    const r = payload.report;
    this.setData({
      r,
      checks: (r.checks || []).map((c) => ({ ...c, gradeClass: GRADE_CLASS[c.grade] || "g-unknown" })),
      issues: r.issues || [],
      timeline: (r.timeline || []).filter((t) => t.t),
      strengths: r.strengths || [],
      limitations: r.limitations || [],
      tempo: [
        { k: "向心上举", v: r.tempo.up },
        { k: "顶峰收缩", v: r.tempo.top },
        { k: "离心下放", v: r.tempo.down },
      ],
    });
  },

  again() {
    wx.redirectTo({ url: "/pages/index/index" });
  },
});