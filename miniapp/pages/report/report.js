const app = getApp();

const GRADE_CLASS = {
  良好: "good",
  较好: "good",
  待改善: "bad",
  轻微问题: "warn",
  待确认: "unknown",
};

const EDGES = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [28, 30], [27, 31], [28, 32],
];

Page({
  data: {
    r: null,
    checks: [],
    issues: [],
    strengths: [],
    limitations: [],
    demoReady: false,
    demoPlaying: true,
    demoCredit: "",
  },

  onLoad() {
    const payload = wx.getStorageSync("lastReport");
    if (!payload || !payload.report) {
      wx.redirectTo({ url: "/pages/index/index" });
      return;
    }
    const r = payload.report;
    this.action = payload.action || "curl_barbell";
    this.setData({
      r,
      checks: (r.checks || []).map((c) => ({ ...c, gradeClass: GRADE_CLASS[c.grade] || "unknown" })),
      issues: r.issues || [],
      strengths: r.strengths || [],
      limitations: r.limitations || [],
    });
  },

  onReady() {
    this.loadDemo();
  },

  onUnload() {
    this.playing = false;
  },

  loadDemo() {
    wx.request({
      url: app.globalData.apiBase + "/api/v1/demos/" + this.action,
      timeout: 8000,
      success: (res) => {
        if (res.statusCode !== 200 || !res.data || !res.data.points) return;
        this.demo = res.data;
        const src = res.data.source || {};
        this.setData({
          demoReady: true,
          demoCredit: src.license && src.license !== "内部测试素材" ? "素材：" + src.title + " · " + src.license : "示范动画 · 暂用本地素材",
        });
        this.initCanvas();
      },
      fail: () => {},
    });
  },

  initCanvas() {
    wx.createSelectorQuery()
      .select("#demoCanvas")
      .fields({ node: true, size: true })
      .exec((res) => {
        const info = res && res[0];
        if (!info || !info.node) return;
        const canvas = info.node;
        const dpr = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : 2;
        canvas.width = info.width * dpr;
        canvas.height = info.height * dpr;
        const ctx = canvas.getContext("2d");
        ctx.scale(dpr, dpr);
        this.canvas = canvas;
        this.ctx = ctx;
        this.w = info.width;
        this.h = info.height;
        this.startLoop();
      });
  },

  startLoop() {
    const demo = this.demo;
    if (!demo) return;
    const fps = demo.fps || 24;
    const total = demo.points.length;
    let start = 0;
    this.playing = true;

    const tick = (ts) => {
      if (!this.playing) return;
      if (!start) start = ts;
      const elapsed = (ts - start) / 1000;
      const idx = Math.floor(elapsed * fps) % total;
      this.drawFrame(demo.points[idx]);
      this.canvas.requestAnimationFrame(tick);
    };
    this.canvas.requestAnimationFrame(tick);
  },

  drawFrame(points) {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.w;
    const h = this.h;
    ctx.clearRect(0, 0, w, h);

    // 地面
    ctx.strokeStyle = "#d1e4db";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w * 0.08, h * 0.94);
    ctx.lineTo(w * 0.92, h * 0.94);
    ctx.stroke();

    const scale = h * 0.34;
    const ox = w * 0.5;
    const oy = h * 0.62; // 髋中点的屏幕位置

    const xy = (i) => [ox + points[i][0] * scale, oy + points[i][1] * scale];

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // 远侧肢体先画，淡一点
    ctx.strokeStyle = "#a8c8bb";
    ctx.lineWidth = 3;
    for (const [a, b] of EDGES) {
      const isFar = (a === 12 || a === 14 || a === 24 || a === 26) || (b === 12 || b === 14 || b === 24 || b === 26);
      if (!isFar) continue;
      const p1 = xy(a);
      const p2 = xy(b);
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.stroke();
    }

    // 近侧肢体
    ctx.strokeStyle = "#304d47";
    ctx.lineWidth = 5;
    for (const [a, b] of EDGES) {
      const isFar = (a === 12 || a === 14 || a === 24 || a === 26) || (b === 12 || b === 14 || b === 24 || b === 26);
      if (isFar) continue;
      const p1 = xy(a);
      const p2 = xy(b);
      ctx.beginPath();
      ctx.moveTo(p1[0], p1[1]);
      ctx.lineTo(p2[0], p2[1]);
      ctx.stroke();
    }

    // 肩肘腕高亮
    ctx.fillStyle = "#177d99";
    for (const i of [11, 13, 15]) {
      const [x, y] = xy(i);
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  again() {
    wx.redirectTo({ url: "/pages/index/index" });
  },
});