const app = getApp();

Page({
  data: {
    busy: false,
    percent: 0,
    status: "",
    error: "",
    action: "curl_barbell",
    apiBase: "",
  },

  onLoad() {
    this.setData({ apiBase: app.getApiBase() });
  },

  editApiBase() {
    wx.showModal({
      title: "接口地址",
      editable: true,
      placeholderText: "https://xxxx.loca.lt",
      content: this.data.apiBase,
      success: (r) => {
        if (!r.confirm) return;
        if (app.setApiBase(r.content)) {
          this.setData({ apiBase: app.getApiBase(), error: "", status: "接口地址已更新" });
        }
      },
    });
  },

  chooseAction(e) {
    this.setData({ action: e.currentTarget.dataset.action });
  },

  pick() {
    wx.chooseMedia({
      count: 1,
      mediaType: ["video"],
      sourceType: ["album", "camera"],
      maxDuration: 60,
      camera: "back",
      success: (res) => {
        const file = res.tempFiles[0];
        if (!file) return;
        if (file.duration && file.duration > 60) {
          this.setData({ error: "视频超过 60 秒，请剪短一些再试。" });
          return;
        }
        this.upload(file.tempFilePath);
      },
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf("cancel") >= 0) return;
        this.setData({ error: (err && err.errMsg) || "选择视频失败" });
      },
    });
  },

  upload(path) {
    // 上一次的报告先清掉，避免失败时报告页显示旧数据
    wx.removeStorageSync("lastReport");
    this.setData({ busy: true, error: "", status: "上传中…", percent: 0 });

    const task = wx.uploadFile({
      url: app.getApiBase() + "/api/v1/analyses",
      filePath: path,
      name: "file",
      header: { "bypass-tunnel-reminder": "true" },
      formData: { action: this.data.action },
      success: (res) => {
        let data = null;
        try {
          data = JSON.parse(res.data);
        } catch (e) {
          data = null;
        }
        if (res.statusCode !== 200 || !data) {
          this.setData({
            busy: false,
            status: "",
            error: (data && data.detail) || "服务返回了 " + res.statusCode,
          });
          return;
        }
        wx.setStorageSync("lastReport", data);
        this.setData({ busy: false, status: "分析完成", percent: 100 });
        const warning = data.report && data.report.warning;
        if (warning) {
          wx.showModal({
            title: "动作可能选错了",
            content: warning.message,
            confirmText: "仍然查看",
            cancelText: "重新选择",
            success: (r) => {
              if (r.confirm) wx.navigateTo({ url: "/pages/report/report" });
              else this.setData({ status: "" });
            },
          });
          return;
        }
        wx.navigateTo({ url: "/pages/report/report" });
      },
      fail: (err) => {
        this.setData({
          busy: false,
          status: "",
          error: "上传失败：" + ((err && err.errMsg) || "网络异常"),
        });
      },
    });

    task.onProgressUpdate((p) => {
      // 上传占前 70%，服务端分析占后 30%
      const value = Math.min(70, Math.round((p.progress || 0) * 0.7));
      this.setData({ percent: value, status: "上传中… " + value + "%" });
    });
  },
});
