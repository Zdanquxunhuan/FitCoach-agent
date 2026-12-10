const app = getApp();
const scene3d = require("../../utils/scene3d");

// 划船示范：三段内置视频（后侧 / 正侧 / 前侧），运行时写到本地文件再喂给 <video>
const DEMO_B64 = {
  row_back: require("../../assets/demo_row_back.js"),
  row_side: require("../../assets/demo_row_side.js"),
  row_front: require("../../assets/demo_row_front.js"),
};
const ANGLE_ORDER = ["row_back", "row_side", "row_front"];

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
  高位下拉: "pulldown",
};

Page({
  data: {
    r: null,
    checks: [],
    issues: [],
    strengths: [],
    limitations: [],
    demoReady: false,
    isRow: false,
    angle: 1,
    demoVideo: "",
    demoCredit: "",
    demoNote: "",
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
    const isRow = this.action === "row";
    const noDemo = this.action === "pulldown";

    this.setData({
      r,
      isRow,
      demoCredit: isRow ? "三视角示范 · 内置素材" : "示范动画 · 可拖动旋转",
      demoNote: noDemo ? "高位下拉的示范视频还在制作中，先用右侧指标和诊断。" : "",
      checks: (r.checks || []).map((c) => ({ ...c, gradeClass: GRADE_CLASS[c.grade] || "unknown" })),
      issues: r.issues || [],
      strengths: r.strengths || [],
      limitations: r.limitations || [],
    });

    if (isRow) {
      this.prepareRowVideo(1);
    } else if (!noDemo) {
      this.scene = scene3d.createScene(this.action);
      this.yaw = 0.42;
      this.drag = null;
    }
  },

  onReady() {
    this.setData({ demoReady: true }, () => {
      wx.nextTick(() => {
        if (this.data.isRow || this.data.demoNote) return;
        this.initCanvas();
      });
    });
  },

  onUnload() {
    this.playing = false;
  },

  /** 把内置的 base64 视频写到本地文件，再交给 <video> 播放 */
  prepareRowVideo(index) {
    const key = ANGLE_ORDER[index];
    const path = `${wx.env.USER_DATA_PATH}/${key}.mp4`;
    const fs = wx.getFileSystemManager();
    try {
      fs.accessSync(path);
      this.setData({ angle: index, demoVideo: path });
      return;
    } catch (e) {
      // 还没有就写一份
    }
    try {
      fs.writeFileSync(path, DEMO_B64[key], "base64");
      this.setData({ angle: index, demoVideo: path });
    } catch (err) {
      this.setData({ demoCredit: "示范视频加载失败：" + (err.errMsg || "未知错误") });
    }
  },

  setAngle(e) {
    const i = Number(e.currentTarget.dataset.i);
    this.prepareRowVideo(i);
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
    if (!this.canvas || !this.scene) return;
    const cycle = 2600;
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