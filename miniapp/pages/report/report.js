const app = getApp();

Page({
  data: {
    report: null,
    rows: [],
    caveats: [],
    reps: [],
  },

  onLoad() {
    const report = wx.getStorageSync("lastReport");
    if (!report) {
      wx.redirectTo({ url: "/pages/index/index" });
      return;
    }

    const m = report.metrics || {};
    const ref = m.reference || {};
    const rows = [
      { k: "切出重复", v: report.rep_count + " 次", warn: false },
      {
        k: "底部伸展",
        v: m.bottom_flex == null ? "—" : Math.round(m.bottom_flex) + "°",
        warn: m.bottom_flex != null && m.bottom_flex > (ref.bottom_max || 15),
      },
      {
        k: "顶端屈曲",
        v: m.top_flex == null ? "—" : Math.round(m.top_flex) + "°",
        warn: m.top_flex != null && m.top_flex < (ref.top_min || 130),
      },
      {
        k: "行程覆盖",
        v: m.coverage == null ? "—" : Math.round(m.coverage * 100) + "%",
        warn: false,
      },
      { k: "离心/向心", v: m.tempo == null ? "—" : m.tempo.toFixed(2), warn: false },
    ];

    this.setData({
      report,
      rows,
      caveats: (report.quality && report.quality.caveats) || [],
      reps: report.reps || [],
    });
  },

  again() {
    wx.redirectTo({ url: "/pages/index/index" });
  },
});