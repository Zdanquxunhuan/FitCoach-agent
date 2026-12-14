const app = getApp();

// 上传前压缩：4G 上传几十兆的原始视频基本必挂
const ACTION_META = {
  auto: ["自动识别", "上传后由系统判断是哪个动作"],
  curl_barbell: ["站姿杠铃弯举", "肱二头肌 · 侧身拍摄"],
  curl_cable: ["绳索弯举", "肱二头肌 · 侧身拍摄"],
  row: ["坐姿划船", "背阔肌 · 侧身拍摄"],
  pulldown: ["双臂独立式器械高位下拉", "背阔肌 · 侧身拍摄"],
  reverse_fly: ["龙门架站姿反向飞鸟", "三角肌后束 · 正面或背面拍摄"],
};

const COMPRESS = { bitrate: 420, fps: 18, resolution: 0.38 };
const MAX_SECONDS = 30;

Page({
  data: {
    busy: false,
    percent: 0,
    status: "",
    error: "",
    action: "auto",
    actionName: "自动识别",
    actionSub: "上传后由系统判断是哪个动作",
    apiBase: "",
    sizeText: "",
    lastVideo: false,
pending: null,
    hasChallenge: false,
    challenge: null,
    challengePercent: 0,
    challengeNext: "",
    challengeName: "",
    lastReport: null,
    lastShort: "",
  },

  onLoad() {
    this.setData({ apiBase: app.getApiBase() });
  },

loadSide() {
    const ch = wx.getStorageSync("fitcoach_challenge");
    if (ch && ch.goals && ch.goals.length) {
      const done = ch.goals.filter((g) => g.done).length;
      this.setData({
        hasChallenge: true,
        challenge: ch,
        challengePercent: Math.round((done / ch.goals.length) * 100),
        challengeName: ch.actionName || "",
        challengeNext: "下一步 · " + ((ch.goals.find((g) => !g.done) || ch.goals[0]).label || ""),
      });
    } else {
      this.setData({ hasChallenge: false, challenge: null, challengeName: "", challengeNext: "" });
    }

    const last = wx.getStorageSync("lastReport");
    if (last && last.report) {
      const map = { 站姿杠铃弯举: "弯举", 绳索弯举: "绳索", 坐姿划船: "划船", 双臂独立式器械高位下拉: "下拉", 龙门架站姿反向飞鸟: "飞鸟" };
      this.setData({
        lastReport: last.report,
        lastShort: map[last.report.action_name] || "动作",
      });
    } else {
      this.setData({ lastReport: null });
    }
  },

  openLast() {
    wx.navigateTo({ url: "/pages/report/report" });
  },

  onShow() {
    // 报告页判定识别错了，从这里带着视频重新分析
    this.loadSide();
    const pending = wx.getStorageSync("pendingReanalyze");
    if (pending && pending.path) {
      wx.removeStorageSync("pendingReanalyze");
      this.setData({ action: pending.action, status: "重新分析中…" });
      this.upload(pending.path, 0);
    }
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

picker() {
    const keys = ["auto", "curl_barbell", "curl_cable", "row", "pulldown", "reverse_fly"];
    const names = keys.map((k) => ACTION_META[k][0]);
    wx.showActionSheet({
      itemList: names,
      success: (res) => {
        const key = keys[res.tapIndex];
        this.setData({ action: key, actionName: ACTION_META[key][0], actionSub: ACTION_META[key][1] });
      },
    });
  },

confirmPending() {
    this.setData({ pending: null, status: "" });
    wx.navigateTo({ url: "/pages/report/report" });
  },

  changePending() {
    const keys = ["curl_barbell", "curl_cable", "row", "pulldown", "reverse_fly"];
    const names = keys.map((k) => ACTION_META[k][0]);
    wx.showActionSheet({
      itemList: names,
      success: (res) => {
        const key = keys[res.tapIndex];
        const path = wx.getStorageSync("lastVideoPath");
        if (!path) {
          wx.showToast({ title: "视频已释放，请重新选择", icon: "none" });
          return;
        }
        this.setData({
          action: key,
          actionName: ACTION_META[key][0],
          actionSub: ACTION_META[key][1],
          pending: null,
        });
        wx.removeStorageSync("pendingReanalyze");
        this.upload(path, 0);
      },
    });
  },

  goRecords() {
    wx.navigateTo({ url: "/pages/records/records" });
  },

  goCompare() {
    wx.navigateTo({ url: "/pages/compare/compare" });
  },

  goChallenge() {
    wx.navigateTo({ url: "/pages/challenge/challenge" });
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
        if (file.duration && file.duration > MAX_SECONDS) {
          this.setData({ error: "请剪到 " + MAX_SECONDS + " 秒以内（5–15 秒最合适），太长上传会失败。" });
          return;
        }
        this.lastPath = file.tempFilePath;
        wx.setStorageSync("lastVideoPath", file.tempFilePath);
        this.setData({ lastVideo: true });
        this.compressThenUpload(file.tempFilePath, file.size || 0);
      },
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf("cancel") >= 0) return;
        this.setData({ error: (err && err.errMsg) || "选择视频失败" });
      },
    });
  },

  /** 先压缩，再上传；压不了就直接传原文件 */
  compressThenUpload(path, size) {
    this.setData({
      busy: true,
      error: "",
      status: "压缩视频…",
      percent: 0,
      sizeText: size ? this.human(size) : "",
    });

    if (!wx.compressVideo) {
      this.upload(path, size);
      return;
    }

    wx.compressVideo({
      src: path,
      quality: "medium",
      bitrate: COMPRESS.bitrate,
      fps: COMPRESS.fps,
      resolution: COMPRESS.resolution,
      success: (r) => {
        const out = r.tempFilePath || path;
        wx.getFileInfo({
          filePath: out,
          success: (info) => this.upload(out, info.size || 0),
          fail: () => this.upload(out, 0),
        });
      },
      fail: () => {
        // 部分机型/基础库不支持压缩，退化为直传
        this.upload(path, size);
      },
    });
  },

  human(bytes) {
    if (!bytes) return "";
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
    return (bytes / 1024 / 1024).toFixed(1) + " MB";
  },

  upload(path, size) {
    // 上一次的报告先清掉，避免失败时报告页显示旧数据
    wx.removeStorageSync("lastReport");
    this.setData({
      busy: true,
      error: "",
      status: "上传中…",
      percent: 0,
      sizeText: size ? this.human(size) : "",
    });

    const begin = Date.now();
    const task = wx.uploadFile({
      url: app.getApiBase() + "/api/v1/analyses",
      filePath: path,
      name: "file",
      header: { "bypass-tunnel-reminder": "true" },
      formData: { action: this.data.action },
      timeout: 120000,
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
            percent: 0,
            error: this.explain(res.statusCode, data),
          });
          return;
        }
        wx.setStorageSync("lastReport", data);
        const secs = ((Date.now() - begin) / 1000).toFixed(1);
        this.setData({ busy: false, status: "分析完成 · 用时 " + secs + " 秒", percent: 100 });

        // 先停下来确认识别结果，再决定是否查看报告
        const det = data.detected;
        const key = det && det.action ? det.action : this.data.action;
        const meta = ACTION_META[key] || ["", ""];
        this.setData({
          pending: {
            name: (det && det.name) || meta[0] || (data.report && data.report.action_name) || "",
            confidence: (det && det.confidence) || 0,
            note: (det && det.ambiguous) || "",
            warning: (data.report && data.report.warning && data.report.warning.message) || "",
          },
        });
      },
      fail: (err) => {
        this.setData({
          busy: false,
          status: "",
          percent: 0,
          error: this.explainFail(err),
        });
      },
    });

    task.onProgressUpdate((p) => {
      // 上传占前 70%，服务端分析占后 30%
      const value = Math.min(70, Math.round((p.progress || 0) * 0.7));
      const label = value >= 70 ? "上传完成，分析中…" : "上传中… " + value + "%";
      this.setData({ percent: value, status: label });
    });
  },

  explain(status, data) {
    if (data && data.detail) return data.detail;
    if (status === 404) return "接口地址不对（404），检查首页的「接口地址」。";
    if (status === 413) return "视频太大了，换一段短一点的。";
    if (status >= 500) return "服务端出错了（" + status + "），稍后再试。";
    return "服务返回了 " + status;
  },

  explainFail(err) {
    const msg = (err && err.errMsg) || "";
    if (msg.indexOf("timeout") >= 0) {
      return "上传超时。可能是视频太大或接口地址失效——检查首页的「接口地址」，或换一段短一点的视频。";
    }
    if (msg.indexOf("domain list") >= 0) {
      return "域名未校验：开发者工具里勾选「不校验合法域名」。";
    }
    if (msg.indexOf("ERR_CONNECTION_REFUSED") >= 0) {
      return "接口地址连不上：如果填的是 127.0.0.1 或局域网 IP，手机在 4G 下访问不到，要用公网地址。";
    }
    return "上传失败：" + (msg || "网络异常");
  },
});