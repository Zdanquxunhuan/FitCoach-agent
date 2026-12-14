const history = require("../../utils/history");
const scene3d = require("../../utils/scene3d");

// 示范视频：划船与高位下拉各三段（后侧 / 正侧 / 前侧），运行时写到本地文件再喂给 <video>
const DEMO_B64 = {
  row_back: require("../../assets/demo_row_back.js"),
  row_side: require("../../assets/demo_row_side.js"),
  row_front: require("../../assets/demo_row_front.js"),
  pulldown_back: require("../../assets/demo_pulldown_back.js"),
  pulldown_side: require("../../assets/demo_pulldown_side.js"),
  pulldown_front: require("../../assets/demo_pulldown_front.js"),
  rf_back: require("../../assets/demo_rf_back.js"),
  rf_front: require("../../assets/demo_rf_front.js"),
  rf_diag: require("../../assets/demo_rf_diag.js"),
};
const DEMO_SETS = {
  row: ["row_back", "row_side", "row_front"],
  pulldown: ["pulldown_back", "pulldown_side", "pulldown_front"],
  reverse_fly: ["rf_diag", "rf_front", "rf_back"],
};
const ANGLE_LABELS = ["后侧面", "正侧面", "前侧面"];
const ANGLE_LABELS_BY_ACTION = { reverse_fly: ["斜后方", "正面", "斜前方"] };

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
  双臂独立式器械高位下拉: "pulldown",
  龙门架站姿反向飞鸟: "reverse_fly",
};

Page({
  data: {
    r: null,
    checks: [],
    issues: [],
    strengths: [],
    limitations: [],
    demoReady: false,
    isVideoDemo: false,
    angle: 1,
    angleLabels: ANGLE_LABELS,
    demoVideo: "",
    demoCredit: "",
    demoNote: "",
    detectedName: "",
    detectedConfidence: 0,
    detectedNote: "",
    lastVideoPath: "",
    observation: "",
    dateText: "",
    basisOpen: false,
    basisText: "",
    cue: "",
    cueBody: "",
  },

  onLoad(q) {
    const all = history.records();
    const payload = history.get(q.id);
    if (!payload) return wx.navigateBack();
    this.payload = payload;
    const current = all.find(x => x.id === q.id);
    const group = all.filter(x => x.action === payload.action);
    this.previous = group[group.findIndex(x => x.id === q.id)+1];
    this.setData({demo:!!q.demo, canCompare:!!this.previous, dateText:current.date,
      seconds:current.seconds, reps:current.reps});
    if (q.demo) wx.setNavigationBarTitle({title:"动作示范"});
    const r = payload.report;
    const clip = getApp().globalData.lastClip;
    const cycles = (payload.reps || []).filter(x => x.t_start != null).map((x,i) => ({
      ...x, number:i+1, label:(x.flags || []).join(" · "),
      span:x.t_start.toFixed(1)+"–"+x.t_bottom_next.toFixed(1)+" 秒"
    }));
    this.setData({
      cycles, activeCycle:-1, slow:false,
      clip:clip && clip.id === q.id ? clip.path : "",
      isRow:payload.action === "row",
      press:["dip","bench_press","pushdown"].includes(payload.action),
      effort:({dip:"撑起",bench_press:"推起",pushdown:"下压"})[payload.action] || "发力",
      partial:(payload.quality || {}).partial || 0
    });
    // 中文名最可靠：老报告没有 action 字段时也能对上
    this.action = ACTION_KEYS[r.action_name] || payload.action || "curl_barbell";
    this.demoKeys = DEMO_SETS[this.action] || null;
    const isVideoDemo = !!this.demoKeys;

    this.setData({
      r,
      isVideoDemo,
      demoCredit: isVideoDemo ? "示范素材 · 内置" : "示范动画 · 可拖动旋转",
      angleLabels: ANGLE_LABELS_BY_ACTION[this.action] || ANGLE_LABELS,
      checks: (r.checks || []).map((c) => ({ ...c, gradeClass: GRADE_CLASS[c.grade] || "unknown" })),
      detectedName: (payload.detected && payload.detected.name) || "",
      detectedConfidence: (payload.detected && payload.detected.confidence) || 0,
      detectedNote: (payload.detected && payload.detected.ambiguous) || "",
      observation: (r.issues && r.issues.length)
        ? r.issues[0].title + "——" + (r.issues[0].body || r.issues[0].why || "")
        : (r.final || r.verdict || ""),
      basisText:
        (r.checks || [])
          .filter((c) => c.grade === "待改善" || c.grade === "待确认")
          .map((c) => c.label + "：" + c.detail)
          .join("　") || (r.final || ""),
      cue: (r.issues && r.issues.length) ? (r.issues[0].advice || "") : (payload.action === "row" && cycles.some(x => x.label) ? "回看标注的动作，比较每次的节奏和幅度" : ""),
      cueBody: (r.issues && r.issues.length) ? (r.issues[0].body || r.issues[0].why || "") : "",
      issues: r.issues || [],
      strengths: r.strengths || [],
      limitations: r.limitations || [],
    });

    if (!q.demo) return;
    if (isVideoDemo) {
      this.prepareDemoVideo(1);
    } else {
      this.scene = scene3d.createScene(this.action);
      this.yaw = 0.42;
      this.drag = null;
    }
  },

  replay(e) {
    if (!this.data.clip) return;
    const i = Number(e.currentTarget.dataset.i);
    const cycle = this.data.cycles[i];
    this.setData({activeCycle:i});
    wx.pageScrollTo({selector:"#evidence",duration:180});
    const player = wx.createVideoContext("reviewClip",this);
    player.seek(cycle.t_start);
    player.playbackRate(this.data.slow ? 0.5 : 1);
    player.play();
  },

  speed() {
    const slow = !this.data.slow;
    this.setData({slow});
    wx.createVideoContext("reviewClip",this).playbackRate(slow ? 0.5 : 1);
  },

  checkEnd(e) {
    const cycle = this.data.cycles[this.data.activeCycle];
    if (cycle && e.detail.currentTime >= cycle.t_bottom_next) {
      wx.createVideoContext("reviewClip",this).pause();
      this.setData({activeCycle:-1});
    }
  },

  clipUnavailable() {
    this.setData({clip:"", activeCycle:-1});
  },

  onReady() {
    if (!this.data.demo) return;
    this.setData({ demoReady: true }, () => {
      wx.nextTick(() => {
        if (this.data.isVideoDemo) return;
        this.initCanvas();
      });
    });
  },

  onUnload() {
    this.playing = false;
  },

  /** 把内置的 base64 视频写到本地文件，再交给 <video> 播放 */
  prepareDemoVideo(index) {
    const keys = this.demoKeys || DEMO_SETS.row;
    const key = keys[index];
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
    this.prepareDemoVideo(i);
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

  toggleBasis() {
    this.setData({basisOpen: !this.data.basisOpen});
  },

  showDemo() {
    wx.navigateTo({url:"/pages/report/report?demo=1&id="+this.payload.analysis_id});
  },

  back() {
    wx.navigateBack();
  },

  goCompare() {
    wx.navigateTo({url:"/pages/compare/compare?before="+this.previous.id+"&after="+this.payload.analysis_id});
  },

  goChallenge() {
    if (!this.payload.engine || this.payload.engine.version === "0.2.0") {
      return wx.showToast({title:"请用新版重新分析后建立挑战",icon:"none"});
    }
    if (this.payload.report.warning) return wx.showToast({title:"请先核对训练动作",icon:"none"});
    const job = history.start(this.payload);
    if (!job) return wx.showToast({title:"暂无可改善的目标",icon:"none"});
    wx.navigateTo({url:"/pages/challenge/challenge?id="+job.baselineId});
  }
});
