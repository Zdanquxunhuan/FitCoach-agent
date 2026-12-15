const reviews = require("../../utils/reviews");

Page({
  data: { path: "", hint: "", busy: false, error: "", status: "" },

  pick() {
    if (this.data.busy) return;
    wx.chooseMedia({
      count: 1, mediaType: ["video"], maxDuration: 10,
      sourceType: ["album", "camera"], sizeType: ["original"],
      success: res => this.inspect(res.tempFiles[0].tempFilePath),
      fail: e => {
        if (!/cancel/.test(e.errMsg)) this.setData({ error: "无法选择视频，请检查相册或相机权限。" });
      }
    });
  },

  inspect(path) {
    this.setData({ path: "", longPath: "", hint: "", error: "", busy: true, status: "正在读取视频…" });
    wx.getVideoInfo({
      src: path,
      success: info => {
        const duration = Number(info.duration);
        if (!(duration > 0)) return this.fail("无法读取视频时长，请重新选择。");
        if (duration > 10) {
          this.setData({ busy: false, longPath: path, status: "", error: "视频超过 10 秒，请手动选取连续片段。" });
          return;
        }
        this.setData({ busy: false, status: "", path, duration: duration.toFixed(2) });
      },
      fail: () => this.fail("无法打开视频，请换一段 MP4 或 MOV。")
    });
  },

  trim() {
    if (!wx.openVideoEditor) return this.fail("请在相册裁剪到 10 秒以内再选择。");
    wx.openVideoEditor({
      filePath: this.data.longPath,
      success: res => this.inspect(res.tempFilePath),
      fail: () => this.setData({ error: "也可以在相册裁剪到 10 秒以内再选择。" })
    });
  },

  change(e) { this.setData({ hint: e.detail.value }); },
  fail(error) { this.setData({ error, busy: false, status: "" }); },

  submit() {
    if (this.data.busy || !this.data.path) return;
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
        this.setData({ busy: false, status: "" });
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
