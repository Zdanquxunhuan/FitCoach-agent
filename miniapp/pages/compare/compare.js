const app = getApp();

const ACTIONS = [
  { key: "curl_barbell", name: "站姿杠铃弯举" },
  { key: "curl_cable", name: "绳索弯举" },
  { key: "row", name: "坐姿划船" },
  { key: "pulldown", name: "双臂独立式器械高位下拉" },
  { key: "reverse_fly", name: "龙门架站姿反向飞鸟" },
];

const MAX_SECONDS = 20;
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
        if (res.statusCode !== 200 || !data) {
          return reject(new Error((data && data.detail) || "服务返回了 " + res.statusCode));
        }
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
    await new Promise((r) => setTimeout(r, 1500));
    return uploadOnce(path, action);
  }
}

Page({
  data: {
    actions: ACTIONS,
    action: "row",
    actionLabel: "坐姿划船",
    before: null,
    after: null,
    busy: false,
    step: "",
    percent: 0,
    error: "",
    result: null,
    beforeLabel: "",
    afterLabel: "",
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
          this.setData({ error: "请剪到 " + MAX_SECONDS + " 秒以内（5–15 秒最合适）。" });
          return;
        }
        const patch = { error: "", result: null };
        patch[slot] = { path: f.tempFilePath, duration: f.duration || 0 };
        this.setData(patch);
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
    this.setData({ busy: true, error: "", result: null, step: "处理第一段…", percent: 0 });

    try {
      this.setData({ step: "上传之前的视频…", percent: 15 });
      const p1 = await compress(before.path);
      const r1 = await upload(p1, action);

      this.setData({ step: "上传现在的视频…", percent: 55 });
      const p2 = await compress(after.path);
      const r2 = await upload(p2, action);

      this.setData({ step: "对比中…", percent: 85 });
      const cmp = await this.requestCompare(r1.analysis_id, r2.analysis_id);

      const rows = (cmp.simple && cmp.simple.rows) || [];
      this.setData({
        busy: false,
        percent: 100,
        step: "",
        result: cmp,
        beforeLabel: rows.length ? rows[0].before : "",
        afterLabel: rows.length ? rows[0].after : "",
      });
      this.drawFrames();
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

  /** 两张小的姿势示意：各画一帧骨架 */
  drawFrames() {
    const r = this.data.result;
    if (!r || (r.simple && r.simple.blocked)) return;
    const frames = r.keyframes || {};
    const before = (frames.before || {}).peak;
    const after = (frames.after || {}).peak;

    const paint = (selector, pts, color) => {
      wx.createSelectorQuery()
        .select(selector)
        .fields({ node: true, size: true })
        .exec((res) => {
          const info = res && res[0];
          if (!info || !info.node || !pts) return;
          const canvas = info.node;
          const dpr = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : 2;
          canvas.width = info.width * dpr;
          canvas.height = info.height * dpr;
          const ctx = canvas.getContext("2d");
          ctx.scale(dpr, dpr);
          const w = info.width;
          const h = info.height;
          ctx.clearRect(0, 0, w, h);

          const scale = h * 0.46;
          const ox = w / 2;
          const oy = h * 0.56;
          const xy = (i) => [ox + pts[i][0] * scale, oy + pts[i][1] * scale];
          const edges = [
            [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
            [11, 23], [12, 24], [23, 24],
            [23, 25], [25, 27], [24, 26], [26, 28],
          ];
          ctx.strokeStyle = color;
          ctx.lineWidth = 4;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          edges.forEach(([a, b]) => {
            const p1 = xy(a);
            const p2 = xy(b);
            ctx.beginPath();
            ctx.moveTo(p1[0], p1[1]);
            ctx.lineTo(p2[0], p2[1]);
            ctx.stroke();
          });
          // 头
          const nose = xy(0);
          ctx.beginPath();
          ctx.arc(nose[0], nose[1] + 8, scale * 0.09, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
        });
    };

    paint("#kfA", before, "#163e42");
    paint("#kfB", after, "#0a7268");
  },

  goReport() {
    wx.navigateTo({ url: "/pages/report/report" });
  },

  goChallenge() {
    wx.navigateTo({ url: "/pages/challenge/challenge" });
  },

  back() {
    wx.navigateBack({ fail: () => wx.redirectTo({ url: "/pages/index/index" }) });
  },

  reset() {
    this.setData({ before: null, after: null, result: null, error: "", busy: false, percent: 0 });
  },
});