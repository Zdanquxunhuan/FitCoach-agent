const LOCAL_API = "http://127.0.0.1:8100";
// 真机（包括“真机调试”）访问不到 127.0.0.1，也经常不在同一个局域网，
// 所以还要有一个公网地址兜底。隧道重启会换名字，换的时候同步改这里。
// 这台开发机的局域网地址，换电脑或换网段时也要同步改。
const LAN_API = "http://192.168.23.48:8100";
const TUNNEL_API = "https://angry-mouse-10.loca.lt";
// 本机/局域网几毫秒就该有回应；隧道要绕公网，得给几秒。
const PROBE_TIMEOUT = 1500;
const REMOTE_PROBE_TIMEOUT = 8000;

function inDevtools() {
  const device = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
  return device.platform === "devtools";
}

function isLocal(base) {
  return /^https?:\/\/(127\.0\.0\.1|localhost|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(base);
}

App({
  globalData: {
    defaultApiBase: TUNNEL_API,
    localApiBase: LOCAL_API,
    lanApiBase: LAN_API,
    // 探测成功过的接口，页面都优先用它。
    resolvedApiBase: "",
  },

  // 模拟器直连本机；真机先看用户设置，再回落到隧道。
  getApiBase() {
    if (this.globalData.resolvedApiBase) return this.globalData.resolvedApiBase;
    const saved = (wx.getStorageSync("apiBase") || "").replace(/\/+$/, "");
    const remote = this.globalData.defaultApiBase;
    if (!inDevtools()) return saved || remote;
    // 兼容旧版保存过的默认隧道，保留用户另设的调试服务。
    return wx.getStorageSync("devtoolsApiBase") || (saved && saved !== remote ? saved : LOCAL_API);
  },

  setApiBase(url) {
    const clean = String(url || "").trim().replace(/\/+$/, "");
    if (!clean) return false;
    wx.setStorageSync(inDevtools() ? "devtoolsApiBase" : "apiBase", clean);
    // 用户改了地址就重新探测，别让旧结果盖住新设置。
    this.globalData.resolvedApiBase = "";
    return true;
  },

  // 依次要探测的候选接口：用户的设置优先，然后才是本机、局域网、隧道。
  candidates() {
    const savedDev = (wx.getStorageSync("devtoolsApiBase") || "").replace(/\/+$/, "");
    const saved = (wx.getStorageSync("apiBase") || "").replace(/\/+$/, "");
    const list = [];
    if (savedDev) list.push(savedDev);
    if (saved) list.push(saved);
    list.push(LOCAL_API, LAN_API);
    if (!inDevtools()) list.push(this.globalData.defaultApiBase);
    return list.filter((url, i) => url && list.indexOf(url) === i);
  },

  probeApi(base) {
    return new Promise((resolve) => {
      wx.request({
        url: base + "/healthz",
        method: "GET",
        timeout: isLocal(base) ? PROBE_TIMEOUT : REMOTE_PROBE_TIMEOUT,
        // 隧道服务（localtunnel 之类）会给不带这个头的请求回提醒页，必须认清真正的 json 才算通。
        header: { "bypass-tunnel-reminder": "true" },
        success: (res) => resolve(!!(res && res.statusCode === 200 && res.data && res.data.ok === true)),
        fail: () => resolve(false),
      });
    });
  },

  // 真机调试能访问电脑上的 127.0.0.1，普通真机只能访问局域网地址，所以逐个试。
  async resolveApiBase() {
    const cached = this.globalData.resolvedApiBase;
    if (cached) return cached;
    const list = this.candidates();
    for (let i = 0; i < list.length; i += 1) {
      if (await this.probeApi(list[i])) {
        this.globalData.resolvedApiBase = list[i];
        return list[i];
      }
    }
    return this.getApiBase();
  },

  // 上传失败后重新探测，避免把失效地址一直缓存下去。
  forgetApiBase() {
    this.globalData.resolvedApiBase = "";
  },
});
