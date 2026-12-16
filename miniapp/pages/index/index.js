const reviews = require("../../utils/reviews");

const picker = require("../../utils/exercisePicker");

Page({
  data: { groups:picker.groups, choosing:false, recent:[], path: "", hint: "", busy: false, error: "", status: "" },

  pick() {
    if (this.data.busy) return;
    wx.chooseMedia({
      count: 1, mediaType: ["video"], maxDuration: 10,
      sourceType: ["album", "camera"], sizeType: ["original"],
      success: ({ tempFiles: [file] }) => this.inspect(file.tempFilePath, file.duration),
      fail: e => {
        if (!/cancel/.test(e.errMsg)) this.setData({ error: "无法选择视频，请检查相册或相机权限。" });
      }
    });
  },

  inspect(path, selectedDuration) {
    let recent = [];
    try { recent = picker.recent(reviews.list()); } catch (_) { /* Storage unavailable. */ }
    this.setData({ recent, choosing:false, path: "", longPath: "", hint: "", duration: "", error: "", busy: true, status: "正在读取视频…" });
    const fallback = err => {
      console.warn("[FitCoach] getVideoInfo", err && err.errMsg || "未获取有效时长");
      this.preview(path, selectedDuration);
    };
    if (!wx.getVideoInfo) return fallback();
    wx.getVideoInfo({
      src: path,
      success: info => {
        const seconds = Number(info.duration);
        if (Number.isFinite(seconds) && seconds > 0) this.preview(path, seconds);
        else fallback();
      },
      fail: fallback
    });
  },

  preview(path, seconds) {
    const duration = Number(seconds);
    if (Number.isFinite(duration) && duration > 10) {
      this.setData({ path: "", busy: false, longPath: path, status: "", error: "视频超过 10 秒，请手动选取连续片段。" });
      return;
    }
    // Some clients return no duration. The local service checks again before inference.
    const label = Number.isFinite(duration) && duration > 0 ? duration.toFixed(2) : "";
    this.setData({ busy: false, status: "", path, duration: label });
  },

  metadata(e) {
    const path = e.currentTarget.dataset.path;
    if (this.data.busy || !path || path !== this.data.path) return;
    const seconds = Number(e.detail.duration);
    if (Number.isFinite(seconds) && seconds > 0) this.preview(path, seconds);
  },

  trim() {
    if (!wx.openVideoEditor) return this.fail("请在相册裁剪到 10 秒以内再选择。");
    wx.openVideoEditor({
      filePath: this.data.longPath,
      success: res => this.inspect(res.tempFilePath, res.duration),
      fail: () => this.setData({ error: "也可以在相册裁剪到 10 秒以内再选择。" })
    });
  },

  browse() {
    if (this.data.busy) return;
    const group = this.data.group || picker.groups[0];
    this.setData({ choosing:true, query:"", group, options:picker.options("", group) });
  },
  cancelChoice() { this.setData({ choosing:false }); },
  filterGroup(e) {
    const group = e.currentTarget.dataset.name;
    this.setData({ group, query:"", options:picker.options("", group) });
  },
  search(e) {
    const query = e.detail.value;
    this.setData({ query, options:picker.options(query, this.data.group) });
  },
  choose(e) {
    if (this.data.busy) return;
    const name = e.currentTarget.dataset.name;
    this.setData({ hint:name.trim(), choosing:false, error:"" });
  },
  custom() {
    const name = this.data.query.trim();
    if (name && !this.data.busy) this.setData({ hint:name.trim(), choosing:false, error:"" });
  },
  automatic() {
    if (!this.data.busy) this.setData({ hint:"", choosing:false, error:"" });
  },
  fail(error) { this.setData({ error, busy: false, status: "" }); },

  submit() {
    if (this.data.busy || this.data.choosing || !this.data.path) return;
    this.setData({ busy: true, status: "正在上传视频…", error: "" });
    this.task = wx.uploadFile({
      url: "http://127.0.0.1:8101/review", name: "video", filePath: this.data.path,
      header: { "X-Review": "confirm" }, formData: { hint: this.data.hint.trim() },
      timeout: 270000,
      success: res => {
        let data;
        try { data = JSON.parse(res.data); } catch (_) { return this.fail("服务响应异常，请检查本机复盘服务。"); }
        if (res.statusCode !== 200 || !data.report) {
          return this.fail(typeof data.detail === "string" ? data.detail : "未生成报告，请检查视频。");
        }
        const id = reviews.save(data);
        this.setData({ busy:false, status:"", recent:picker.recent([{title:data.report.action},
          ...this.data.recent.map(title => ({title}))]) });
        wx.navigateTo({ url: "/pages/review/review?id=" + id,
          fail: () => this.fail("报告打开失败，请在训练记录中查看。") });
      },
      fail: () => this.fail("连接失败或超时，请检查本机 8101 服务。不会自动重新分析。")
    });
    this.task.onProgressUpdate(p => {
      if (this.data.busy && p.progress === 100) this.setData({ status: "正在核对动作与次数，请稍候…" });
    });
  },

  onUnload() { if (this.task && this.data.busy) this.task.abort(); }
});
