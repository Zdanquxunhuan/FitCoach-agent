const app = getApp();
const MAX_SECONDS = 20;

const ACTIONS = [
  { key: "curl_barbell", name: "站姿杠铃弯举" },
  { key: "curl_cable", name: "绳索弯举" },
  { key: "row", name: "坐姿划船" },
  { key: "pulldown", name: "双臂独立式器械高位下拉" },
  { key: "reverse_fly", name: "龙门架站姿反向飞鸟" },
];

// 判定文字 → ASCII 类名（WXSS 不接受中文选择器）
const VERDICT_CLASS = { 改善: "v-up", 保持: "v-keep", 退步: "v-down", 待确认: "v-unknown" };

// 与单次分析一致的压缩参数
const COMPRESS = { bitrate: 380, fps: 18, resolution: 0.36 };

function compress(path) {
  return new Promise((resolve) => {
    if (!wx.compressVideo) return resolve(path);
    wx.compressVideo({
      src: path,
      quality: "medium",
      bitrate: COMPRESS.bitrate,
      fps: COMPRESS.fps,
      resolution: COMPRESS.resolution,
      success: (r) => resolve(r.tempFilePath || path),
      fail: () => resolve(path),
    });
  });
}

function uploadOnce(path, action) {
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: app.getApiBase() + "/api/v1/analyses",
      filePath: path,
      name: "file",
      header: { "bypass-tunnel-reminder": "true" },
      formData: { action },
      timeout: 120000,
      success: (res) => {
        let data = null;
        try {
          data = JSON.parse(res.data);
        } catch (e) {}
        if (res.statusCode !== 200 || !data) return reject(new Error((data && data.detail) || "服务返回了 " + res.statusCode));
        resolve(data);
      },
      fail: (err) => reject(new Error((err && err.errMsg) || "上传失败")),
    });
  });
}

async function upload(path, action) {
  try {
    return await uploadOnce(path, action);
  } catch (e) {
    // 隧道偶尔断连，等 1.5 秒重试一次
    await new Promise((r) => setTimeout(r, 1500));
    return uploadOnce(path, action);
  }
}

Page({
  data: {
    actions: ACTIONS,
    action: "row",
    before: null,
    after: null,
    busy: false,
    step: "",
    percent: 0,
    error: "",
    result: null,
    actionLabel: "坐姿划船",
    phase: 1,
    phaseLabels: ["起始", "拉到位", "回放"],
  },

  pickAction() {
    const keys = ACTIONS.map((a) => a.key);
    const names = ACTIONS.map((a) => a.name);
    wx.showActionSheet({
      itemList: names,
      success: (res) => {
        this.setData({ action: keys[res.tapIndex], actionLabel: names[res.tapIndex] });
      },
    });
  },

  chooseAction(e) {
    this.setData({ action: e.currentTarget.dataset.key, result: null });
  },

  pickBefore() {
    this.pickSlot("before");
  },

  pickAfter() {
    this.pickSlot("after");
  },

  pickSlot(slot) {
    wx.chooseMedia({
      count: 1,
      mediaType: ["video"],
      sourceType: ["album", "camera"],
      maxDuration: 60,
      camera: "back",
      success: (res) => {
        const f = res.tempFiles[0];
        if (!f) return;
        if (f.duration && f.duration > MAX_SECONDS) {
          this.setData({ error: "对比要求两段都短一点：请剪到 " + MAX_SECONDS + " 秒以内（5–15 秒最合适）。" });
          return;
        }
        const patch = {};
        patch[slot] = { path: f.tempFilePath, duration: f.duration || 0, label: slot === "before" ? "之前" : "现在" };
        this.setData(Object.assign({ error: "", result: null }, patch));
      },
      fail: () => {},
    });
  },

  async start() {
    const { before, after, action } = this.data;
    if (!before || !after) {
      this.setData({ error: "两段视频都要选：之前的和现在的。" });
      return;
    }
    this.setData({ busy: true, error: "", result: null, step: "压缩第一段…", percent: 0 });

    try {
      this.setData({ step: "上传之前的视频…", percent: 15 });
      const p1 = await compress(before.path);
      const r1 = await upload(p1, action);

      this.setData({ step: "上传现在的视频…", percent: 55 });
      const p2 = await compress(after.path);
      const r2 = await upload(p2, action);

      this.setData({ step: "对比中…", percent: 85 });
      const cmp = await this.requestCompare(r1.analysis_id, r2.analysis_id);

cmp.dimensions = (cmp.dimensions || []).map((d) =>
        Object.assign({}, d, { vClass: VERDICT_CLASS[d.verdict] || "v-unknown" })
      );
      this.setData({ busy: false, percent: 100, step: "", result: cmp });
      this.drawKeyframes();
    } catch (err) {
      this.setData({ busy: false, percent: 0, step: "", error: err.message || String(err) });
    }
  },

  requestCompare(beforeId, afterId) {
    return new Promise((resolve, reject) => {
      wx.request({
        url: app.getApiBase() + "/api/v1/compare_ids",
        method: "POST",
        header: { "Content-Type": "application/json", "bypass-tunnel-reminder": "true" },
        data: { before_id: beforeId, after_id: afterId },
        timeout: 60000,
        success: (res) => {
          if (res.statusCode !== 200) {
            return reject(new Error((res.data && res.data.detail) || "对比失败（" + res.statusCode + "）"));
          }
          resolve(res.data);
        },
        fail: (err) => reject(new Error((err && err.errMsg) || "对比请求失败")),
      });
    });
  },

  setPhase(e) {
    this.setData({ phase: Number(e.currentTarget.dataset.i) }, () => this.drawKeyframes());
  },

  drawKeyframes() {
    const r = this.data.result;
    if (!r) return;
    const key = ["start", "peak", "release"][this.data.phase];
    const before = (r.keyframes.before || {})[key];
    const after = (r.keyframes.after || {})[key];
    if (!before && !after) return;

    wx.createSelectorQuery()
      .select("#kf")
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
        const w = info.width;
        const h = info.height;
        ctx.clearRect(0, 0, w, h);

        const drawOne = (pts, ox, color) => {
          if (!pts) return;
          const scale = h * 0.34;
          const oy = h * 0.58;
          const xy = (i) => [ox + pts[i][0] * scale, oy + pts[i][1] * scale];
          const edges = [
            [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
            [11, 23], [12, 24], [23, 24],
            [23, 25], [25, 27], [24, 26], [26, 28],
          ];
          ctx.strokeStyle = color;
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          for (const [a, b] of edges) {
            const p1 = xy(a);
            const p2 = xy(b);
            ctx.beginPath();
            ctx.moveTo(p1[0], p1[1]);
            ctx.lineTo(p2[0], p2[1]);
            ctx.stroke();
          }
          ctx.fillStyle = color;
          for (const i of [11, 13, 15, 23, 25, 27]) {
            const [x, y] = xy(i);
            ctx.beginPath();
            ctx.arc(x, y, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
        };

        drawOne(before, w * 0.25, "#a8c8bb");
        drawOne(after, w * 0.75, "#304d47");

        ctx.fillStyle = "#93a8a0";
        ctx.font = "12px sans-serif";
        ctx.fillText("之前", w * 0.25 - 12, 18);
        ctx.fillText("现在", w * 0.75 - 12, 18);
      });
  },

  goReport() {
    wx.navigateTo({ url: "/pages/report/report" });
  },

  goChallenge() {
    wx.navigateTo({ url: "/pages/challenge/challenge" });
  },

  reset() {
    this.setData({ before: null, after: null, result: null, error: "" });
  },
});