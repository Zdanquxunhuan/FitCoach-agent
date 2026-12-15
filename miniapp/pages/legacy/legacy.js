const history = require("../../utils/history");
const app = getApp();

// 上传前压缩：4G 上传几十兆的原始视频基本必挂
const ACTION_META = {
  pushdown: ["绳索下压", "侧拍，拍清拉索方向"],
  dip: ["双杠臂屈伸", "侧拍，肩肘与双杠入镜"],
  bench_press: ["卧推", "侧拍，肩肘腕入镜"],
  auto: ["自动识别", "上传后由系统判断是哪个动作"],
  curl_barbell: ["站姿杠铃弯举", "肱二头肌 · 侧身拍摄"],
  curl_cable: ["绳索弯举", "肱二头肌 · 侧身拍摄"],
  row: ["坐姿划船", "背阔肌 · 侧身拍摄"],
  pulldown: ["高位下拉", "背阔肌 · 侧身拍摄"],
  reverse_fly: ["龙门架站姿反向飞鸟", "三角肌后束 · 正面或背面拍摄"],
};

const actionKeys = Object.keys(ACTION_META).filter(key => key !== "auto");
const COMPRESS = { bitrate: 420, fps: 18, resolution: 0.38 };
const MAX_SECONDS = 30;

Page({
  data: {
    busy: false,
    percent: 0,
    status: "",
    error: "",
    action: "auto",
    actionOptions: actionKeys.map(key => ACTION_META[key][0]),
    actionName: "自动识别",
    actionSub: "上传后由系统判断是哪个动作",
    canRetry: false,
    sizeText: "",
    pending: null,
  },

  retryUpload() {
    if (this.data.busy || !this.data.canRetry) return;
    this.upload(this.retryPath, this.retrySize);
  },

  confirmPending() {
    if (!this.data.pending) return;
    if (this.data.pending.chooseGear) {
      wx.showActionSheet({
        itemList: ["杠铃弯举", "绳索弯举", "其他器械"],
        success: ({tapIndex}) => {
          if (tapIndex === 2) {
            wx.showToast({title:"暂不支持其他器械，未保存报告", icon:"none"});
            this.cancelPending();
            return;
          }
          const action = tapIndex ? "curl_cable" : "curl_barbell";
          if (action === this.payload.action) {
            this.setData({pending:{...this.data.pending, chooseGear:false}});
            this.confirmPending();
          } else {
            this.setData({action, pending:null});
            this.upload(this.retryPath, this.retrySize);
          }
        }
      });
      return;
    }
    try {
      history.save(this.payload);
    } catch (err) {
      this.setData({error:"保存报告失败，请检查本地存储空间"});
      return;
    }
    app.globalData.lastClip = { id:this.payload.analysis_id, path:this.data.preview };
    this.cancelPending();
    wx.navigateTo({ url: "/pages/report/report?id=" + this.payload.analysis_id });
  },

  cancelPending() {
    this.setData({pending: null, status: "", error: "", canRetry:false});
    wx.setNavigationBarTitle({title: "FitCoach"});
  },

  changePending(e) {
    const action = actionKeys[Number(e.detail.value)];
    if (!action || this.data.busy) return;
    this.setData({action,actionName:ACTION_META[action][0],actionSub:ACTION_META[action][1],pending:null});
    this.upload(this.retryPath, this.retrySize);
  },

  pick() {
    if (this.data.busy) return;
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
        this.setData({ preview: file.tempFilePath, pending: null, action: "auto" });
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
      canRetry: false,
      busy: true,
      error: "",
      status: "压缩视频…",
      percent: 0,
      sizeText: size ? this.human(size) : "",
    });

    // 小文件直接上传，避免低分辨率竖屏再次缩小后丢失手腕。
    if (!wx.compressVideo || (size > 0 && size <= 2 * 1024 * 1024)) {
      return this.upload(path, size);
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
    this.retryPath = path;
    this.retrySize = size;
    this.setData({
      canRetry: false,
      busy: true,
      error: "",
      status: "上传中…",
      percent: 0,
      sizeText: size ? this.human(size) : "",
    });

    const begin = Date.now();
    // 真机（含真机调试）不一定能访问 127.0.0.1，先探测出这台设备真正能连上的接口。
    return app.resolveApiBase().then((base) => this.sendFile(base, path, begin));
  },

  sendFile(base, path, begin) {
    const task = wx.uploadFile({
      url: base + "/api/v1/analyses",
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
        if (res.statusCode !== 200 || !data || !data.analysis_id || !data.report) {
          this.setData({
            canRetry: res.statusCode >= 500,
            busy: false,
            status: "",
            percent: 0,
            error: this.explain(res.statusCode, data, base),
          });
          return;
        }
        this.payload = data;
        wx.setNavigationBarTitle({title: "确认动作"});
        const secs = ((Date.now() - begin) / 1000).toFixed(1);
        this.setData({ busy: false, status: "分析完成 · 用时 " + secs + " 秒", percent: 100 });

        // 先停下来确认识别结果，再决定是否查看报告
        const det = this.data.action === "auto" ? data.detected : null;
        const key = det && det.action ? det.action : this.data.action;
        const meta = ACTION_META[key] || ["", ""];
        this.setData({
          actionIndex: Math.max(0, actionKeys.indexOf(key)),
          pending: {
            chooseGear: !!(det && det.ambiguous && key.startsWith("curl_")),
            name: (det && det.ambiguous && key.startsWith("curl_") ? "弯举 · 请确认器械" : "") || (det && det.name) || meta[0] || (data.report && data.report.action_name) || "",
            confidence: (det && det.confidence) || 0,
            note: (det && det.ambiguous) || "",
            warning: (data.report && data.report.warning && data.report.warning.message) || "",
          },
        });
      },
      fail: (err) => {
        const message = (err && err.errMsg) || "";
        // 连接层失败说明这个地址不能用，下次上传重新探测。
        app.forgetApiBase();
        this.setData({
          canRetry: /socket hang up|ECONNRESET|CONNECTION_REFUSED|ECONNREFUSED|timeout|timed out|network/i.test(message),
          busy: false,
          status: "",
          percent: 0,
          error: this.explainFail(message, base),
        });
      },
    });

    task.onProgressUpdate((p) => {
      // 上传占前 70%，服务端分析占后 30%
      const value = Math.min(70, Math.round((p.progress || 0) * 0.7));
      const label = value >= 70 ? "上传完成，分析中…" : "上传中… " + value + "%";
      this.setData({ percent: value, status: label });
    });
    return task;
  },

  explain(status, data, base) {
    if (data && data.detail) return data.detail;
    if (status === 200) return "接口没有返回有效的分析报告，请检查训练记录中的「接口设置」。";
    if (status === 404) return "接口地址不对（404），检查训练记录中的「接口设置」。";
    if (status === 413) return "视频太大了，换一段短一点的。";
    if (status >= 500) {
      // 503 多半是中转（隧道/代理）挂了：把正在用的地址一起显示，方便判断是谁返回的。
      return "服务端出错了（" + status + "），稍后再试。接口：" + (base || app.getApiBase());
    }
    return "服务返回了 " + status;
  },

  explainFail(msg, base) {
    if (/socket hang up|ECONNRESET|CONNECTION_REFUSED|ECONNREFUSED/i.test(msg)) {
      return base === app.globalData.localApiBase
        ? "本机分析服务连接中断，请确认服务已在 8100 端口启动后重试。"
        : "分析服务连接中断，请重试或在训练记录的「接口设置」中检查地址。";
    }
    if (msg.indexOf("timeout") >= 0) {
      return "上传超时。可能是视频太大或接口地址失效——检查训练记录中的「接口设置」，或换一段短一点的视频。";
    }
    if (msg.indexOf("domain list") >= 0) {
      return "当前接口未通过微信域名校验，请检查小程序的上传域名配置。";
    }
    // 真机连不上时，把能用的局域网地址直接给出来，省得再去翻设置。
    return "上传失败：" + (msg || "网络异常") + "（接口 " + (base || app.getApiBase()) + "）。真机可在「训练记录 → 接口设置」填电脑局域网地址 " + app.globalData.lanApiBase + "。";
  },
});
