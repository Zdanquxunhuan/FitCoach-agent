const history = require("../../utils/history");
const app = getApp();

const ACTIONS = [
  { key: "curl_barbell", name: "站姿杠铃弯举" },
  { key: "curl_cable", name: "绳索弯举" },
  { key: "row", name: "坐姿划船" },
  { key: "pulldown", name: "双臂独立式器械高位下拉" },
  { key: "reverse_fly", name: "龙门架站姿反向飞鸟" },
];

const MAX_SECONDS = 20;
const COMPRESS = { bitrate: 420, fps: 18, resolution: 0.38 };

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

  onLoad(q) {
    if (q.before && q.after) {
      this.setData({fromRecords:true});
      this.comparePair(q.before,q.after);
    }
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
      history.save(r1);
      history.save(r2);
      await this.comparePair(r1.analysis_id, r2.analysis_id);
    } catch (err) {
      this.setData({busy:false,error:err.message});
    }
  },

  async comparePair(before,after) {
    this.ids = [before,after];
    this.setData({busy:true,step:"对比中…",error:""});
    try {
      const cmp = await history.compare(before,after);
      const rows = cmp.simple.rows || [];
      const records = history.records();
      const dates = this.ids.map(id => records.find(x => x.id === id).date);
      this.setData({busy:false,result:cmp,dates,
        beforeLabel:rows.length ? rows[0].before : "",
        afterLabel:rows.length ? rows[0].after : ""
      }, () => this.drawFrames());
    } catch (err) {
      this.setData({busy:false,error:err.message});
    }
  },

  drawFrames: require("../../utils/frames"),

  goReport() {
    wx.navigateTo({url:"/pages/report/report?id="+this.ids[1]});
  },

  reset() {
    if (this.data.fromRecords) {
      const pages = getCurrentPages();
      if (pages[pages.length-2].route === "pages/records/records") return wx.navigateBack();
      const action = history.get(this.ids[1]).action;
      return wx.redirectTo({url:"/pages/records/records?action="+action+"&ids="+this.ids.join(",")});
    }
    this.setData({before:null,after:null,result:null,error:"",busy:false,percent:0});
  }
});
