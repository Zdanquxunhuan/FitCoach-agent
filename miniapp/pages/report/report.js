const app = getApp();
const scene3d = require("../../utils/scene3d");

const GRADE_CLASS = {
  良好: "good",
  较好: "good",
  待改善: "bad",
  轻微问题: "warn",
  待确认: "unknown",
};

const ACTION_KEYS = {
  站姿杠铃弯举: "curl_barbell",
  绳索弯举: "curl_cable",
  坐姿划船: "row",
};

Page({
  data: {
    r: null,
    checks: [],
    issues: [],
    strengths: [],
    limitations: [],
    demoReady: false,
    demoCredit: "示范动画 · 可拖动旋转",
  },

  onLoad() {
    const payload = wx.getStorageSync("lastReport");
    if (!payload || !payload.report) {
      wx.redirectTo({ url: "/pages/index/index" });
      return;
    }
    const r = payload.report;
    // 中文名最可靠：老报告没有 action 字段时也能对上
    this.action = ACTION_KEYS[r.action_name] || payload.action || "curl_barbell";
    this.scene = scene3d.createScene(this.action);
    this.yaw = 0.42;
    this.drag = null;
    this.setData({
      r,
      checks: (r.checks || []).map((c) => ({ ...c, gradeClass: GRADE_CLASS[c.grade] || "unknown" })),
      issues: r.issues || [],
      strengths: r.strengths || [],
      limitations: r.limitations || [],
    });
  },

  onReady() {
    // 先让 canvas 渲染出来，再去取节点；wx:if 未渲染时选择器查不到
    this.setData({ demoReady: true }, () => {
      wx.nextTick(() => this.initCanvas());
    });
  },

  onUnload() {
    this.playing = false;
  },

  initCanvas() {
    wx.createSelectorQuery()
      .select("#demoCanvas")
      .fields({ node: true, size: true })
      .exec((res) => {
        const info = res && res[0];
        if (!info || !info.node) {
          console.warn("demo canvas not ready");
          return;
        }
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
    if (!this.canvas) return;
    const cycle = 2600; // 一次完整动作的毫秒数
    let start = 0;
    this.playing = true;

    const tick = (ts) => {
      if (!this.playing || !this.ctx) return;
      if (!start) start = ts;
      const phase = ((ts - start) % cycle) / cycle;
      this.scene.draw(this.ctx, this.w, this.h, {
        t: phase,
        yaw: this.yaw,
        pitch: 0.16,
        muscles: true,
      });
      this.canvas.requestAnimationFrame(tick);
    };
    this.canvas.requestAnimationFrame(tick);
  },

  onTouchStart(e) {
    const t = e.touches && e.touches[0];
    this.drag = t ? t.clientX : null;
  },

  onTouchMove(e) {
    const t = e.touches && e.touches[0];
    if (!t || this.drag == null) return;
    this.yaw += (t.clientX - this.drag) * 0.012;
    this.drag = t.clientX;
  },

  onTouchEnd() {
    this.drag = null;
  },

  again() {
    wx.redirectTo({ url: "/pages/index/index" });
  },
});