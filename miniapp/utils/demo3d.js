/**
 * FitCoach 示范动画：程序化 3D 人形（canvas 2d 手绘）
 *
 * 不依赖视频或模型：手写骨架 + 透视投影 + 胶囊体着色。
 * 单位：躯干（肩中点到髋中点）= 1，按成年男性比例换算。
 *
 * 比例依据（真人 1.75m）：
 *   躯干 0.50m = 1.0            → 肩高 1.45m、髋高 0.95m
 *   大臂 0.32m = 0.64           → 前臂 0.26m = 0.52
 *   大腿 0.45m = 0.90           → 小腿 0.43m = 0.86
 *   头高 0.23m = 0.46（半径 0.23，画成椭圆）
 *   地面在髋下方约 1.90 个单位
 */

var BODY = {
  chestY: 1.0,
  neckY: 1.12,
  headY: 1.3,
  headRx: 0.13,
  headRy: 0.2,
  shoulderZ: 0.17,
  hipZ: 0.1,
  upperArm: 0.64,
  foreArm: 0.52,
  hand: 0.14,
  thigh: 0.9,
  shin: 0.86,
  foot: 0.18,
  groundOffset: 1.9,
  seatedGroundOffset: 0.62,
};

function smoothstep(x) {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
}

/** 动作参数：phase 0..1 */
function poseFor(action, phase) {
  var up = 0.45, top = 0.55;
  var s;
  if (phase < up) {
    s = smoothstep(phase / up);
  } else if (phase < top) {
    s = 1;
  } else {
    s = 1 - smoothstep((phase - top) / (1 - top));
  }

  if (action === "row") {
    return { flex: 22 + 96 * s, lean: -5 * s, seated: true, pull: s };
  }
  if (action === "curl_cable") {
    return { flex: 26 + 92 * s, lean: -3 * s, seated: false, pull: s };
  }
  return { flex: 10 + 122 * s, lean: -4 * s, seated: false, pull: s };
}

function rotZ(v, deg) {
  var r = (deg * Math.PI) / 180;
  var c = Math.cos(r), s = Math.sin(r);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

function buildJoints(p) {
  var B = BODY;
  var lean = p.lean || 0;
  var flex = (p.flex * Math.PI) / 180;

  var pelvis = [0, 0, 0];
  var chest = rotZ([0, B.chestY, 0], lean);
  var neck = rotZ([0.01, B.neckY, 0], lean);
  var head = rotZ([0.02, B.headY, 0], lean);

  var J = {
    pelvis: pelvis,
    chest: chest,
    neck: neck,
    head: head,
    shoulders: {},
    elbows: {},
    wrists: {},
    hips: {},
    knees: {},
    ankles: {},
  };

  ["L", "R"].forEach(function (side) {
    var z = side === "L" ? -B.shoulderZ : B.shoulderZ;
    var hipZ = side === "L" ? -B.hipZ : B.hipZ;

    var shoulder = [chest[0] * 0.9, chest[1] * 0.98, z];
    var elbow = [shoulder[0], shoulder[1] - B.upperArm, z];
    var dir = [Math.sin(flex), -Math.cos(flex), 0];
    var wrist = [elbow[0] + dir[0] * B.foreArm, elbow[1] + dir[1] * B.foreArm, z];
    var hand = [wrist[0] + dir[0] * B.hand, wrist[1] + dir[1] * B.hand, z];

    J.shoulders[side] = shoulder;
    J.elbows[side] = elbow;
    J.wrists[side] = wrist;
    J.hands = J.hands || {};
    J.hands[side] = hand;

    J.hips[side] = [0, 0, hipZ];
    if (p.seated) {
      J.knees[side] = [B.thigh * 0.92, 0.02, hipZ];
      J.ankles[side] = [B.thigh * 0.92, -B.seatedGroundOffset + 0.08, hipZ];
    } else {
      J.knees[side] = [0.06, -B.thigh, hipZ];
      J.ankles[side] = [0.02, -B.thigh - B.shin, hipZ];
    }
  });

  return J;
}

/** 自动取景：保证头顶到脚底都放进画布 */
function framing(w, h, p) {
  // 固定用站立高度取景：这样坐姿看起来真的「更矮」，而不是被放大填满画布
  var ground = BODY.groundOffset;
  var top = BODY.headY + BODY.headRy;
  var total = top + ground;
  var scale = (h - 26) / total;
  var ox = w * 0.46;
  var oy = h - 13 - ground * scale;
  return { scale: scale, ox: ox, oy: oy };
}

function makeProjector(scale, ox, oy) {
  var f = 3.4;
  return function (pt) {
    var k = f / (f + pt[2] * 0.9);
    return [ox + pt[0] * scale * k, oy - pt[1] * scale * k, pt[2], k];
  };
}

function capsule(ctx, a, b, r1, r2, c1, c2) {
  var dx = b[0] - a[0], dy = b[1] - a[1];
  var len = Math.sqrt(dx * dx + dy * dy) || 1;
  var nx = -dy / len, ny = dx / len;

  var g = ctx.createLinearGradient(a[0] + nx * r1, a[1] + ny * r1, a[0] - nx * r1, a[1] - ny * r1);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2);
  ctx.fillStyle = g;

  ctx.beginPath();
  ctx.arc(a[0], a[1], r1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(b[0], b[1], r2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(a[0] + nx * r1, a[1] + ny * r1);
  ctx.lineTo(b[0] + nx * r2, b[1] + ny * r2);
  ctx.lineTo(b[0] - nx * r2, b[1] - ny * r2);
  ctx.lineTo(a[0] - nx * r1, a[1] - ny * r1);
  ctx.closePath();
  ctx.fill();
}

var NEAR = ["#6b9c88", "#2f574a"];
var FAR = ["#9dc0b1", "#628a7a"];
var CLOTH_NEAR = ["#4a7a69", "#26473d"];
var CLOTH_FAR = ["#7ba795", "#4a7163"];

function drawFrame(ctx, w, h, phase, action) {
  var p = poseFor(action || "curl_barbell", phase);
  var J = buildJoints(p);
  var fr = framing(w, h, p);
  var P = makeProjector(fr.scale, fr.ox, fr.oy);

  ctx.clearRect(0, 0, w, h);

  // 地面投影
  ctx.save();
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = "#2f574a";
  var gy = P([0, -0.001, 0])[1];
  ctx.beginPath();
  ctx.ellipse(fr.ox + fr.scale * 0.08, gy + 2, fr.scale * 0.5, fr.scale * 0.07, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawSide(ctx, P, J, "L", true);
  drawTorso(ctx, P, J, fr);
  drawSide(ctx, P, J, "R", false);
}

function drawTorso(ctx, P, J, fr) {
  var pel = P(J.pelvis);
  var chest = P(J.chest);
  var r = fr.scale;
  capsule(ctx, pel, chest, 0.15 * r, 0.17 * r, CLOTH_NEAR[0], CLOTH_NEAR[1]);

  var neck = P(J.neck);
  capsule(ctx, chest, neck, 0.06 * r, 0.055 * r, NEAR[0], NEAR[1]);

  var head = P(J.head);
  var rx = BODY.headRx * r * head[3];
  var ry = BODY.headRy * r * head[3];
  var g = ctx.createRadialGradient(head[0] - rx * 0.35, head[1] - ry * 0.3, rx * 0.15, head[0], head[1], ry);
  g.addColorStop(0, "#84ab9b");
  g.addColorStop(1, "#35594c");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(head[0], head[1], rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawSide(ctx, P, J, side, far) {
  var skin = far ? FAR : NEAR;
  var cloth = far ? CLOTH_FAR : CLOTH_NEAR;
  var r = 0;

  var sh = P(J.shoulders[side]);
  var el = P(J.elbows[side]);
  var wr = P(J.wrists[side]);
  var hip = P(J.hips[side]);
  var kn = P(J.knees[side]);
  var an = P(J.ankles[side]);

  // 半径按投影系数缩放，远侧自然更细
  var u = 260 * (sh[3] || 1) * 0.0016; // ≈0.42 单位→像素的系数占位
  var k = function (px) { return px; };

  capsule(ctx, sh, el, 0.075 * sh[3] * 240, 0.058 * el[3] * 240, skin[0], skin[1]);
  capsule(ctx, el, wr, 0.055 * el[3] * 240, 0.04 * wr[3] * 240, skin[0], skin[1]);

  ctx.fillStyle = far ? "#a8c7b9" : "#6d9b88";
  ctx.beginPath();
  ctx.arc(wr[0], wr[1], 0.042 * wr[3] * 240, 0, Math.PI * 2);
  ctx.fill();

  capsule(ctx, hip, kn, 0.105 * hip[3] * 240, 0.075 * kn[3] * 240, cloth[0], cloth[1]);
  capsule(ctx, kn, an, 0.07 * kn[3] * 240, 0.05 * an[3] * 240, skin[0], skin[1]);

  ctx.fillStyle = far ? "#9dc0b1" : "#4b7264";
  var fw = 0.05 * an[3] * 240;
  ctx.beginPath();
  ctx.ellipse(an[0] + fw * 0.9, an[1] + fw * 0.2, fw * 1.7, fw * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
}

var API = { drawFrame: drawFrame, poseFor: poseFor, buildJoints: buildJoints, framing: framing };

if (typeof module !== "undefined" && module.exports) {
  module.exports = API;
} else if (typeof window !== "undefined") {
  window.demo3d = API;
}