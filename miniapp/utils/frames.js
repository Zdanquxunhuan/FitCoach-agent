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

module.exports = function drawFrames() {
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
  };
