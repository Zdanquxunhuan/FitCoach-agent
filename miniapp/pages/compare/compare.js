const evidence = require("../../utils/evidence");
const history = require("../../utils/history");
const app = getApp();

const ACTIONS = [
  { key: "pushdown", name: "绳索下压" },
  { key: "dip", name: "双杠臂屈伸" },
  { key: "bench_press", name: "卧推" },
  { key: "curl_barbell", name: "站姿杠铃弯举" },
  { key: "curl_cable", name: "绳索弯举" },
  { key: "row", name: "坐姿划船" },
  { key: "pulldown", name: "高位下拉" },
  { key: "reverse_fly", name: "龙门架站姿反向飞鸟" },
];

const MAX_SECONDS = 20;
const COMPRESS = { bitrate: 420, fps: 18, resolution: 0.38 };

function compress(path, size) {
  return new Promise((resolve) => {
    if (!wx.compressVideo || (size > 0 && size <= 2 * 1024 * 1024)) return resolve(path);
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

async function uploadOnce(path, action) {
  const base = await app.resolveApiBase();
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: base + "/api/v1/analyses",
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
  ...evidence.handlers,
  data: {
    actions: ACTIONS,
    actionIndex: ACTIONS.findIndex(x => x.key === "row"),
    action: "row",
    actionLabel: "坐姿划船",
    before: null,
    after: null,
    busy: false,
    step: "",
    percent: 0,
    error: "",
    result: null,
    fromRecords: false,
    dates: [],
    evidence: null,
  },

  onLoad(q) {
    if (q.before && q.after) {
      this.comparePair(q.before,q.after,true);
    }
  },

  pickAction(e) {
    const index = Number(e.detail.value);
    const item = ACTIONS[index];
    if (item) this.setData({action:item.key,actionLabel:item.name,actionIndex:index});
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
        patch[slot] = { path: f.tempFilePath, size:f.size, duration: f.duration || 0 };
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
      const p1 = await compress(before.path, before.size);
      const r1 = await upload(p1, action);

      this.setData({ step: "上传现在的视频…", percent: 55 });
      const p2 = await compress(after.path, after.size);
      const r2 = await upload(p2, action);

      this.setData({ step: "对比中…", percent: 85 });
      history.save(r1);
      history.save(r2);
      await this.comparePair(r1.analysis_id, r2.analysis_id);
    } catch (err) {
      this.setData({busy:false,error:err.message});
    }
  },

  async comparePair(before,after,fromRecords = false) {
    this.ids = [before,after];
    this.setData({fromRecords, busy:true,step:"对比中…",error:"",result:null,evidence:null});
    try {
      const cmp = await history.compare(before,after);
      if (!cmp || !cmp.simple || !Array.isArray(cmp.simple.rows)) {
        throw new Error("对比数据不完整，请重新选择记录");
      }
      const records = history.records();
      const dates = this.ids.map(id => (records.find(x => x.id === id) || {}).date || "历史记录");
      // Only send the fields used by the summary. Render it before reading optional images.
      const result = {action_name:cmp.action_name || "前后对比", simple:cmp.simple,
        counts:cmp.counts || {improved:0}};
      this.setData({busy:false,result,dates}, () => {
        if (this.data.result) evidence.show(this, this.ids, result, ["上次","本次"]);
      });
    } catch (err) {
      this.setData({busy:false,error:(err && err.message) || "对比失败，请重新选择记录"});
    }
  },

  retry() {
    if (!this.data.busy && this.ids) this.comparePair(this.ids[0],this.ids[1],this.data.fromRecords);
  },

  goReport() {
    wx.navigateTo({url:"/pages/report/report?id="+this.ids[1]});
  },

  reset() {
    if (this.data.fromRecords) {
      const pages = getCurrentPages();
      if (pages.length > 1 && pages[pages.length-2].route === "pages/records/records") return wx.navigateBack();
      const action = (history.get(this.ids[1]) || {}).action || "";
      return wx.redirectTo({url:"/pages/records/records?action="+action+"&ids="+this.ids.join(",")});
    }
    this.setData({before:null,after:null,result:null,error:"",busy:false,percent:0});
  }
});
