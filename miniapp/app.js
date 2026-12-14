const LOCAL_API = "http://127.0.0.1:8100";

function inDevtools() {
  const device = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
  return device.platform === "devtools";
}

App({
  globalData: {
    defaultApiBase: "https://champagne-capture-favorites-cms.trycloudflare.com",
  },

  // 模拟器直连本机的分析服务。真机上的 127.0.0.1 指向手机自身。
  getApiBase() {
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
    return true;
  },
});
