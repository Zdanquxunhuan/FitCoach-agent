/**
 * FitCoach 3D 动作示范（移植自 Seated-Row.html 的软件渲染器）
 *
 * 没有 3D 引擎：把人体拆成椭圆体网格，每个网格生成四边形面片，
 * 用画家算法按深度排序，再用一个方向光做 Lambert 着色。
 *
 * 用法：
 *   const scene = createScene("row");
 *   scene.draw(ctx, w, h, { t: 0.5, yaw: 0.42, pitch: 0.19, muscles: true });
 *
 * 坐标系：x 向前（人与器械朝向），y 向上，z 向右；单位约为「米」。
 */

var add = function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; };
var sub = function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };
var mul = function (a, s) { return [a[0] * s, a[1] * s, a[2] * s]; };
var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
var cross = function (a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
};
var len = function (a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); };
var unit = function (a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
var mix = function (a, b, t) { return add(a, mul(sub(b, a), t)); };

var COLORS = {
  skin: [214, 172, 138],
  shirt: [86, 140, 124],
  shorts: [62, 77, 81],
  shoe: [60, 71, 76],
  steel: [130, 150, 145],
  pad: [49, 68, 66],
  hair: [49, 48, 44],
  muscle: [196, 104, 86],
  floor: [198, 220, 208],
};

// 网格密度：手机上降到 8x12 仍然足够平滑
var SEG_U = 8;
var SEG_V = 12;

function createScene(action) {
  var faces = [];
  var width = 0, height = 0, scale = 1, yaw = 0.42, pitch = 0.16;

  function face(points, color) {
    var n = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
    faces.push({ points: points, color: color, n: n });
  }

  function ellipsoid(c, r, color, axis) {
    var up = unit(axis || [0, 1, 0]);
    var right = unit(cross(Math.abs(up[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], up));
    var front = cross(up, right);
    var p = function (i, j) {
      var a = (Math.PI * i) / SEG_U;
      var b = (2 * Math.PI * j) / SEG_V;
      return add(
        c,
        add(
          mul(up, r[1] * Math.cos(a)),
          add(mul(right, r[0] * Math.sin(a) * Math.cos(b)), mul(front, r[2] * Math.sin(a) * Math.sin(b)))
        )
      );
    };
    for (var i = 0; i < SEG_U; i++) {
      for (var j = 0; j < SEG_V; j++) {
        face([p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)], color);
      }
    }
  }

  function rod(a, b, r, color) {
    var axis = unit(sub(b, a));
    var u = unit(cross(Math.abs(axis[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], axis));
    var v = cross(axis, u);
    var q = function (c, j) {
      return add(c, add(mul(u, r * Math.cos((j * Math.PI) / 6)), mul(v, r * Math.sin((j * Math.PI) / 6))));
    };
    for (var j = 0; j < 12; j++) {
      face([q(a, j), q(b, j), q(b, j + 1), q(a, j + 1)], color);
    }
  }

  function box(c, s, color) {
    var a = s[0] / 2, b = s[1] / 2, d = s[2] / 2;
    var p = [
      [-a, -b, -d], [a, -b, -d], [a, b, -d], [-a, b, -d],
      [-a, -b, d], [a, -b, d], [a, b, d], [-a, b, d],
    ].map(function (v) { return add(c, v); });
    var fs = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [3, 7, 6, 2], [0, 1, 5, 4]];
    for (var i = 0; i < fs.length; i++) {
      face(fs[i].map(function (k) { return p[k]; }), color);
    }
  }

  /** 两段骨骼之间用细长椭圆体连接 */
  function limb(a, b, r1, r2, color) {
    var d = sub(b, a);
    ellipsoid(mix(a, b, 0.5), [r1, (len(d) * 0.57) || 0.01, r2], color, d);
  }

  function project(p) {
    var x = p[0], y = p[1], z = p[2];
    var ca = Math.cos(yaw), sa = Math.sin(yaw);
    var u = x * ca + z * sa;
    var v = -x * sa + z * ca;
    var up = y * Math.cos(pitch) - v * Math.sin(pitch);
    var depth = y * Math.sin(pitch) + v * Math.cos(pitch);
    return [width / 2 + u * scale, height * 0.56 - up * scale, depth];
  }

  /** 由两段骨骼长度反解肘部位置 */
  function solveElbow(sh, target, upper, lower, hint) {
    var d = sub(target, sh);
    var dist = len(d);
    var grip = dist > upper + lower - 0.012 ? add(sh, mul(unit(d), upper + lower - 0.012)) : target;
    var span = len(sub(grip, sh));
    var along = (upper * upper - lower * lower + span * span) / (2 * span);
    var offset = Math.sqrt(Math.max(0, upper * upper - along * along));
    var dir = unit(sub(grip, sh));
    var h = unit(hint || [-1, -0.35, 0]);
    var out = unit(sub(h, mul(dir, dot(h, dir))));
    return { grip: grip, elbow: add(add(sh, mul(dir, along)), mul(out, offset)) };
  }

  // ---------------- 画人体 ----------------

  function bodyRow(q, muscles) {
    var hip = [-0.66, 0.88, 0];
    var chest = [-0.69, 1.29, 0];
    var shoulder = [-0.68, 1.4, 0];
    var head = [-0.67, 1.68, 0];

    ellipsoid(hip, [0.18, 0.17, 0.22], COLORS.shorts);
    ellipsoid([-0.68, 1.17, 0], [0.16, 0.34, 0.25], COLORS.shirt);
    ellipsoid(chest, [0.19, 0.21, 0.29], COLORS.shirt);
    ellipsoid([-0.67, 1.52, 0], [0.085, 0.13, 0.085], COLORS.skin);
    ellipsoid(head, [0.12, 0.15, 0.105], COLORS.skin);
    ellipsoid([-0.69, 1.76, 0], [0.118, 0.077, 0.108], COLORS.hair);
    ellipsoid([-0.55, 1.68, 0], [0.035, 0.045, 0.032], COLORS.skin);

    var handleX = -0.06 - 0.48 * q;
    var handleY = 1.24 - 0.19 * q;

    for (var s = -1; s <= 1; s += 2) {
      var sh = add(shoulder, [0, 0, 0.25 * s]);
      var hipSide = add(hip, [0, 0, 0.14 * s]);
      var knee = [-0.02, 0.69, 0.17 * s];
      var ankle = [0.66, 0.36, 0.18 * s];
      var foot = [0.77, 0.34, 0.18 * s];

      limb(hipSide, knee, 0.13, 0.12, COLORS.shorts);
      ellipsoid(knee, [0.1, 0.105, 0.095], COLORS.skin);
      limb(knee, ankle, 0.087, 0.077, COLORS.skin);
      ellipsoid(foot, [0.1, 0.19, 0.078], COLORS.shoe, [1, 0.35, 0]);

      ellipsoid(sh, [0.12, 0.13, 0.11], COLORS.shirt);
      if (muscles) ellipsoid([-0.82, 1.21, 0.18 * s], [0.032, 0.17, 0.085], COLORS.muscle);

      var wrist = [handleX, handleY, 0.11 * s];
      var e = solveElbow(sh, wrist, 0.35, 0.36, [-1, -0.35, 0.18 * s]);

      limb(sh, e.elbow, 0.084, 0.078, COLORS.skin);
      ellipsoid(e.elbow, [0.061, 0.062, 0.058], COLORS.skin);
      limb(e.elbow, e.grip, 0.065, 0.056, COLORS.skin);
      ellipsoid(e.grip, [0.048, 0.07, 0.048], COLORS.skin, sub(e.grip, e.elbow));

      if (s > 0) {
        rod([e.grip[0], e.grip[1], -0.11], [e.grip[0], e.grip[1], 0.11], 0.026, COLORS.pad);
        rod([e.grip[0], e.grip[1], 0], [1.68, 0.83, 0], 0.012, [62, 81, 78]);
      }
    }
  }

  function machineRow() {
    box([-0.66, 0.65, 0], [0.52, 0.13, 0.6], COLORS.pad);
    box([-0.66, 0.32, 0], [0.14, 0.6, 0.18], COLORS.steel);
    box([0.36, 0.1, 0], [2.75, 0.16, 0.2], COLORS.steel);
    box([-0.81, 0.08, 0], [0.18, 0.12, 0.95], COLORS.steel);
    box([1.69, 0.86, 0], [0.18, 1.6, 0.58], COLORS.steel);
    box([1.83, 0.83, 0], [0.17, 1.35, 0.51], COLORS.pad);
    for (var j = 0; j < 9; j++) box([1.57, 0.21 + j * 0.058, 0], [0.24, 0.045, 0.36], COLORS.steel);
    for (var s = -1; s <= 1; s += 2) {
      box([0.83, 0.23, 0.18 * s], [0.17, 0.25, 0.22], COLORS.pad);
      rod([0.78, 0.13, 0.18 * s], [1.16, 0.13, 0.18 * s], 0.035, COLORS.steel);
    }
    ellipsoid([1.65, 0.83, 0], [0.075, 0.075, 0.084], COLORS.pad);
  }

  function bodyCurl(q) {
    // 站姿：髋 0.95，肩 1.5；杠铃随屈肘上移
    var hip = [0, 0.95, 0];
    var chest = [0.02, 1.34, 0];
    var shoulder = [0.02, 1.46, 0];
    var head = [0.03, 1.74, 0];

    ellipsoid(hip, [0.17, 0.17, 0.22], COLORS.shorts);
    ellipsoid([0.01, 1.18, 0], [0.16, 0.3, 0.24], COLORS.shirt);
    ellipsoid(chest, [0.18, 0.2, 0.28], COLORS.shirt);
    ellipsoid([0.02, 1.58, 0], [0.082, 0.12, 0.082], COLORS.skin);
    ellipsoid(head, [0.115, 0.145, 0.105], COLORS.skin);
    ellipsoid([0.01, 1.82, 0], [0.115, 0.075, 0.105], COLORS.hair);
    ellipsoid([0.12, 1.74, 0], [0.035, 0.045, 0.032], COLORS.skin);

    var barY = 1.02 + 0.44 * q;
    var barX = 0.34 - 0.2 * q;

    for (var s = -1; s <= 1; s += 2) {
      var sh = add(shoulder, [0, 0, 0.22 * s]);
      var hipSide = add(hip, [0, 0, 0.13 * s]);
      var knee = [0.05, 0.52, 0.14 * s];
      var ankle = [0.02, 0.08, 0.14 * s];
      var foot = [0.12, 0.05, 0.14 * s];

      limb(hipSide, knee, 0.12, 0.1, COLORS.shorts);
      ellipsoid(knee, [0.1, 0.105, 0.095], COLORS.skin);
      limb(knee, ankle, 0.085, 0.07, COLORS.skin);
      ellipsoid(foot, [0.11, 0.17, 0.075], COLORS.shoe, [1, 0.3, 0]);

      ellipsoid(sh, [0.12, 0.13, 0.11], COLORS.shirt);

      var grip = [barX, barY, 0.19 * s];
      var e = solveElbow(sh, grip, 0.33, 0.31, [-0.2, 1, 0]);

      limb(sh, e.elbow, 0.082, 0.074, COLORS.skin);
      ellipsoid(e.elbow, [0.06, 0.062, 0.058], COLORS.skin);
      limb(e.elbow, e.grip, 0.062, 0.054, COLORS.skin);
      ellipsoid(e.grip, [0.05, 0.068, 0.05], COLORS.skin, sub(e.grip, e.elbow));

      if (s > 0) {
        // 杠铃：横杆 + 两端杠铃片
        rod([barX, barY, -0.42], [barX, barY, 0.42], 0.02, COLORS.steel);
        for (var k = -1; k <= 1; k += 2) {
          ellipsoid([barX, barY, 0.3 * k], [0.19, 0.19, 0.03], [70, 80, 82], [0, 0, 1]);
          ellipsoid([barX, barY, 0.38 * k], [0.14, 0.14, 0.025], [90, 100, 102], [0, 0, 1]);
        }
      }
    }
    // 地板
    box([0, -0.02, 0], [1.6, 0.04, 0.9], COLORS.floor);
  }

  function bodyPulldown(q) {
    // 坐姿高位下拉：手从头顶拉到上胸
    var hip = [0, 0.55, 0];
    var chest = [0.01, 0.98, 0];
    var shoulder = [0.01, 1.08, 0];
    var head = [0.02, 1.34, 0];
    var lean = -4 * q;

    ellipsoid(hip, [0.17, 0.16, 0.22], COLORS.shorts);
    ellipsoid([0.01, 0.84, 0], [0.15, 0.26, 0.23], COLORS.shirt);
    ellipsoid(chest, [0.18, 0.19, 0.28], COLORS.shirt);
    ellipsoid([0.02, 1.2, 0], [0.08, 0.11, 0.08], COLORS.skin);
    ellipsoid(head, [0.115, 0.145, 0.105], COLORS.skin);
    ellipsoid([0.01, 1.42, 0], [0.115, 0.075, 0.105], COLORS.hair);

    var barY = 1.86 - 0.62 * q;
    var barX = 0.3 - 0.1 * q;

    for (var s = -1; s <= 1; s += 2) {
      var sh = add(shoulder, [0, 0, 0.22 * s]);
      var knee = [0.44, 0.55, 0.13 * s];
      var ankle = [0.46, 0.06, 0.13 * s];
      var foot = [0.56, 0.04, 0.13 * s];

      limb(hip, knee, 0.13, 0.1, COLORS.shorts);
      ellipsoid(knee, [0.1, 0.1, 0.095], COLORS.skin);
      limb(knee, ankle, 0.085, 0.07, COLORS.skin);
      ellipsoid(foot, [0.1, 0.16, 0.075], COLORS.shoe, [1, 0.3, 0]);

      ellipsoid(sh, [0.12, 0.13, 0.11], COLORS.shirt);

      var grip = [barX, barY, 0.36 * s];
      var e = solveElbow(sh, grip, 0.33, 0.31, [0.5, -0.2, 0.6 * s]);

      limb(sh, e.elbow, 0.082, 0.074, COLORS.skin);
      ellipsoid(e.elbow, [0.06, 0.062, 0.058], COLORS.skin);
      limb(e.elbow, e.grip, 0.062, 0.054, COLORS.skin);
      ellipsoid(e.grip, [0.05, 0.068, 0.05], COLORS.skin, sub(e.grip, e.elbow));

      if (s > 0) {
        rod([barX, barY, -0.5], [barX, barY, 0.5], 0.019, COLORS.steel);
        rod([barX, barY, 0], [barX, 1.98, 0], 0.012, [62, 81, 78]);
      }
    }

    // 高位滑轮架
    box([barX + 0.12, 1.99, 0], [0.16, 0.1, 0.28], COLORS.pad);
    box([0.92, 1.0, 0], [0.12, 2.0, 0.14], COLORS.steel);
    box([0.5, 0.02, 0], [1.5, 0.04, 0.9], COLORS.floor);
  }

  function draw(ctx, w, h, state) {
    state = state || {};
    var t = state.t || 0;
    yaw = state.yaw == null ? 0.42 : state.yaw;
    pitch = state.pitch == null ? 0.16 : state.pitch;
    width = w;
    height = h;
    scale = Math.min(w / 3.1, h / 2.15) * (action === "row" ? 1 : 1);

    // 动作相位：0-0.38 拉/举，0.38-0.5 顶点，0.5-1 回放
    var q;
    if (t < 0.38) q = (1 - Math.cos((Math.PI * t) / 0.38)) / 2;
    else if (t < 0.5) q = 1;
    else q = (1 + Math.cos((Math.PI * (t - 0.5)) / 0.5)) / 2;

    faces = [];

    // 地面网格
    ctx.strokeStyle = "#cfe2d8";
    ctx.lineWidth = 0.6;
    for (var gx = -3; gx <= 3; gx += 0.6) {
      var a = project([gx, 0, -2]);
      var b = project([gx, 0, 2]);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    for (var gz = -2; gz <= 2; gz += 0.6) {
      var c = project([-3, 0, gz]);
      var d = project([3, 0, gz]);
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(d[0], d[1]);
      ctx.stroke();
    }

    if (action === "row") {
      machineRow();
      bodyRow(q, state.muscles !== false);
    } else if (action === "pulldown") {
      bodyPulldown(q);
    } else {
      bodyCurl(q);
    }

    var light = unit([-0.6, 1, 0.8]);
    var ordered = faces
      .map(function (f) {
        var p = f.points.map(project);
        return { f: f, p: p, depth: (p[0][2] + p[1][2] + p[2][2] + p[3][2]) / 4 };
      })
      .sort(function (a, b) { return a.depth - b.depth; });

    for (var i = 0; i < ordered.length; i++) {
      var o = ordered[i];
      var strength = 0.62 + 0.38 * Math.abs(dot(o.f.n, light));
      var rgb = o.f.color;
      ctx.fillStyle =
        "rgb(" + Math.round(rgb[0] * strength) + "," + Math.round(rgb[1] * strength) + "," + Math.round(rgb[2] * strength) + ")";
      ctx.beginPath();
      var p = o.p;
      ctx.moveTo(p[0][0], p[0][1]);
      ctx.lineTo(p[1][0], p[1][1]);
      ctx.lineTo(p[2][0], p[2][1]);
      ctx.lineTo(p[3][0], p[3][1]);
      ctx.closePath();
      ctx.fill();
    }

    return { faces: ordered.length, scale: scale };
  }

  return { draw: draw };
}

var API = { createScene: createScene };

if (typeof module !== "undefined" && module.exports) {
  module.exports = API;
} else if (typeof window !== "undefined") {
  window.scene3d = API;
}