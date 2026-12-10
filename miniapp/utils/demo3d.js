/**
 * FitCoach 示范动画：程序化 3D 人形（canvas 2d 手绘）
 *
 * 不依赖任何视频或模型：用一套简单骨架 + 透视投影 + 胶囊体着色，
 * 每帧按动作参数（肘屈角、躯干前倾）生成姿态，画出有体积感的人形。
 *
 * 坐标：x 向前（人面朝 +x），y 向上，z 向右（左肢为 -z）。
 * 单位：躯干长度 = 1。
 */

var BODY = {
  pelvisY: 0,
  chestY: 0.95,
  neckY: 1.08,
  headY: 1.24,
  headR: 0.115,
  shoulderX: 0.0,
  shoulderY: 0.92,
  shoulderZ: 0.19,
  hipZ: 0.11,
  upperArm: 0.4,
  foreArm: 0.34,
  hand: 0.1,
  thigh: 0.52,
  shin: 0.48,
  foot: 0.12,
};

/** 动作参数：t 是 0..1 的周期相位 */
function poseFor(action, phase) {
  // 一个完整动作周期：上举 0-0.45，顶峰 0.45-0.55，下放 0.55-1
  var up = 0.45, top = 0.55;
  var s;
  if (phase < up) {
    s = phase / up;
    s = s * s * (3 - 2 * s); // smoothstep
  } else if (phase < top) {
    s = 1;
  } else {
    var d = (phase - top) / (1 - top);
    d = d * d * (3 - 2 * d);
    s = 1 - d;
  }

  if (action === "row") {
    // 划船：肘部向后拉，躯干轻微前后
    return {
      flex: 25 + 95 * s,          // 肘屈角 25→120
      lean: -6 * s,               // 躯干后仰（度）
      knee: 88,                   // 坐姿，膝屈
      seated: true,
      pull: s,
    };
  }
  if (action === "curl_cable") {
    return { flex: 28 + 92 * s, lean: -3 * s, knee: 6, seated: false, pull: s };
  }
  return { flex: 12 + 118 * s, lean: -4 * s, knee: 6, seated: false, pull: s };
}

function rotZ(v, deg) {
  var r = (deg * Math.PI) / 180;
  var c = Math.cos(r), s = Math.sin(r);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

/** 构建一帧的 3D 关节 */
function buildJoints(p) {
  var B = BODY;
  var lean = p.lean || 0;
  var flex = (p.flex * Math.PI) / 180;

  // 骨盆 → 胸（带前倾/后仰）
  var pelvis = [0, B.pelvisY, 0];
  var chest = rotZ([0, B.chestY, 0], lean);
  var neck = rotZ([0, B.neckY, 0], lean);
  var head = rotZ([0.01, B.headY, 0], lean);

  var sh = rotZ([B.shoulderX, B.shoulderY, 0], lean);

  var joints = {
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

    var shoulder = [sh[0], sh[1], z];
    // 大臂自然下垂
    var elbow = [shoulder[0], shoulder[1] - B.upperArm, z];
    // 前臂绕 x 轴（矢状面）旋转 flex
    var dir = [Math.sin(flex), -Math.cos(flex), 0];
    var wrist = [
      elbow[0] + dir[0] * B.foreArm,
      elbow[1] + dir[1] * B.foreArm,
      z,
    ];
    var hand = [
      wrist[0] + dir[0] * B.hand,
      wrist[1] + dir[1] * B.hand,
      z,
    ];

    joints.shoulders[side] = shoulder;
    joints.elbows[side] = elbow;
    joints.wrists[side] = wrist;
    joints.hands = joints.hands || {};
    joints.hands[side] = hand;

    var hip = [0, B.pelvisY, hipZ];
    var knee;
    if (p.seated) {
      // 坐姿：大腿向前，小腿向下
      knee = [B.thigh * 0.95, B.pelvisY, hipZ];
      joints.knees[side] = knee;
      joints.ankles[side] = [B.thigh * 0.95, B.pelvisY - B.shin, hipZ];
    } else {
      var kneeFlex = ((p.knee || 0) * Math.PI) / 180;
      knee = [
        Math.sin(kneeFlex) * B.thigh * 0.35,
        B.pelvisY - B.thigh,
        hipZ,
      ];
      joints.knees[side] = knee;
      joints.ankles[side] = [knee[0] - 0.02, knee[1] - B.shin, hipZ];
    }
    joints.hips[side] = hip;
  });

  return joints;
}

/** 透视投影到画布 */
function makeProjector(w, h, scale, ox, oy) {
  var f = 3.2; // 焦距（越大越接近正交）
  return function (p) {
    var z = p[2];
    var k = f / (f + z * 0.9);
    return [ox + p[0] * scale * k, oy - p[1] * scale * k, z, k];
  };
}

function capsule(ctx, a, b, r1, r2, c1, c2) {
  var dx = b[0] - a[0];
  var dy = b[1] - a[1];
  var len = Math.sqrt(dx * dx + dy * dy) || 1;
  var nx = -dy / len;
  var ny = dx / len;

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

var SKIN_NEAR = ["#5d8f7b", "#2f574a"];
var SKIN_FAR = ["#8fb3a4", "#5f8676"];
var CLOTH = ["#3f6b5c", "#22453a"];

/**
 * 画一帧
 * @param ctx canvas 2d context
 * @param w,h 画布尺寸（css px）
 * @param phase 0..1
 * @param action curl_barbell | curl_cable | row
 */
function drawFrame(ctx, w, h, phase, action) {
  var p = poseFor(action, phase);
  var J = buildJoints(p);

  ctx.clearRect(0, 0, w, h);

  var scale = h * 0.46;
  var ox = w * 0.46;
  var oy = p.seated ? h * 0.86 : h * 0.9;
  var P = makeProjector(w, h, scale, ox, oy);

  // 地面
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = "#2f574a";
  ctx.beginPath();
  ctx.ellipse(ox + 0.05 * scale, oy + 0.02 * scale, scale * 0.55, scale * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 远侧（L）先画
  drawSide(ctx, P, J, "L", true);
  // 躯干
  drawTorso(ctx, P, J);
  // 近侧（R）
  drawSide(ctx, P, J, "R", false);
}

function drawTorso(ctx, P, J) {
  var pel = P(J.pelvis);
  var chest = P(J.chest);
  capsule(ctx, pel, chest, 0.13 * (pel[3] * 260), 0.15 * (chest[3] * 260), CLOTH[0], CLOTH[1]);

  var neck = P(J.neck);
  capsule(ctx, chest, neck, 0.055 * (chest[3] * 260), 0.05 * (neck[3] * 260), SKIN_NEAR[0], SKIN_NEAR[1]);

  var head = P(J.head);
  var hr = 0.115 * head[3] * 260;
  var g = ctx.createRadialGradient(head[0] - hr * 0.3, head[1] - hr * 0.35, hr * 0.2, head[0], head[1], hr);
  g.addColorStop(0, "#7ba394");
  g.addColorStop(1, "#33574b");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(head[0], head[1], hr, 0, Math.PI * 2);
  ctx.fill();
}

function drawSide(ctx, P, J, side, far) {
  var skin = far ? SKIN_FAR : SKIN_NEAR;
  var cloth = far ? ["#5b8a79", "#3a6355"] : CLOTH;

  var sh = P(J.shoulders[side]);
  var el = P(J.elbows[side]);
  var wr = P(J.wrists[side]);
  var hd = P(J.hands[side]);
  var hip = P(J.hips[side]);
  var kn = P(J.knees[side]);
  var an = P(J.ankles[side]);

  var r = 260;

  // 大臂、前臂（裸露皮肤）
  capsule(ctx, sh, el, 0.075 * sh[3] * r, 0.06 * el[3] * r, skin[0], skin[1]);
  capsule(ctx, el, wr, 0.058 * el[3] * r, 0.045 * wr[3] * r, skin[0], skin[1]);

  // 手（简化为小球）
  var hr = 0.05 * hd[3] * r;
  ctx.fillStyle = far ? "#9cbcae" : "#6d9b88";
  ctx.beginPath();
  ctx.arc(wr[0], wr[1], hr, 0, Math.PI * 2);
  ctx.fill();

  // 大腿、小腿（短裤以上的部分用布料）
  capsule(ctx, hip, kn, 0.1 * hip[3] * r, 0.075 * kn[3] * r, cloth[0], cloth[1]);
  capsule(ctx, kn, an, 0.07 * kn[3] * r, 0.05 * an[3] * r, skin[0], skin[1]);

  // 脚
  var fr = 0.055 * an[3] * r;
  ctx.fillStyle = far ? "#8fb3a4" : "#4b7264";
  ctx.beginPath();
  ctx.ellipse(an[0] + fr * 0.8, an[1], fr * 1.6, fr * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
}

var API = { drawFrame: drawFrame, poseFor: poseFor, buildJoints: buildJoints };

if (typeof module !== "undefined" && module.exports) {
  module.exports = API;
} else if (typeof window !== "undefined") {
  window.demo3d = API;
}