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

/** 把 33 个归一化关键点画成一个实心小人（按身高定比例，侧身也不走形） */
function drawFigure(ctx, w, h, pts, palette) {
  if (!pts || !pts.length) return;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  pts.forEach((p) => {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  });
  const bw = Math.max(maxX - minX, 0.001);
  const bh = Math.max(maxY - minY, 0.001);
  // 头顶要留出空间：把人框向上扩一点，避免头被裁掉
  const padTop = bh * 0.12;
  const bh2 = bh + padTop;
  const scale = Math.min((w * 0.82) / bw, (h * 0.88) / bh2);
  const cx = (minX + maxX) / 2;
  const cy = (minY - padTop + maxY) / 2;

  const P = (i) => [w / 2 + (pts[i][0] - cx) * scale, h / 2 + (pts[i][1] - cy) * scale];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

  const shL = P(11), shR = P(12), elL = P(13), elR = P(14), wrL = P(15), wrR = P(16);
  const hipL = P(23), hipR = P(24), knL = P(25), knR = P(26), anL = P(27), anR = P(28);
  const neck = mid(shL, shR);
  const hipMid = mid(hipL, hipR);

  // 所有宽度按人体身高换算：人高约 7.5 个头
  const figH = bh2 * scale;
  const headR = Math.max(10, figH * 0.082);
  const torsoW = Math.max(figH * 0.19, Math.hypot(shL[0] - shR[0], shL[1] - shR[1]) * 0.75);
  const armW = Math.max(8, figH * 0.072);
  const legW = Math.max(10, figH * 0.092);

  const line = (a, b, width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  };
  const limb = (a, b, width) => {
    line(a, b, width + 5, palette.edge);
    line(a, b, width, palette.body);
  };

  // 后侧肢体
  limb(hipR, knR, legW);
  limb(knR, anR, legW * 0.85);
  limb(shR, elR, armW);
  limb(elR, wrR, armW * 0.84);

  // 躯干：颈到胯的粗线，圆头，读起来像身体而不是竹竿
  limb(neck, hipMid, torsoW);
  // 肩与胯加圆，避免方肩
  ctx.beginPath();
  ctx.arc(neck[0], neck[1], torsoW * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = palette.body;
  ctx.fill();
  ctx.strokeStyle = palette.edge;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 前侧肢体
  limb(hipL, knL, legW);
  limb(knL, anL, legW * 0.85);
  limb(shL, elL, armW);
  limb(elL, wrL, armW * 0.84);

  // 手
  [wrL, wrR].forEach((p) => {
    ctx.beginPath();
    ctx.arc(p[0], p[1], armW * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = palette.body;
    ctx.fill();
    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // 脚
  [anL, anR].forEach((p) => {
    ctx.beginPath();
    ctx.arc(p[0], p[1], legW * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = palette.body;
    ctx.fill();
    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // 头
  const headC = [neck[0], neck[1] - headR * 1.25];
  ctx.beginPath();
  ctx.arc(headC[0], headC[1], headR, 0, Math.PI * 2);
  ctx.fillStyle = palette.head;
  ctx.fill();
  ctx.strokeStyle = palette.edge;
  ctx.lineWidth = 2.5;
  ctx.stroke();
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

  /** 两张小人示意：各画一帧关键姿态 */
  drawFrames() {
    const r = this.data.result;
    if (!r || (r.simple && r.simple.blocked)) return;
    const frames = r.keyframes || {};
    const before = (frames.before || {}).peak;
    const after = (frames.after || {}).peak;

    const PALETTE_A = { body: "#d8ece6", edge: "#8fb8b0", head: "#e6d2c2" };
    const PALETTE_B = { body: "#bfe8db", edge: "#0a7268", head: "#e0b894" };

    const paint = (selector, pts, palette) => {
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
          ctx.clearRect(0, 0, info.width, info.height);
          drawFigure(ctx, info.width, info.height, pts, palette);
        });
    };

    paint("#kfA", before, PALETTE_A);
    paint("#kfB", after, PALETTE_B);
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