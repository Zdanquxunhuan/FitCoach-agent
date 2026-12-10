App({
  globalData: {
    defaultApiBase: "https://strong-bobcats-cheat.loca.lt",
  },

  /** 接口地址：优先用本地设置里改过的，其次是默认值 */
  getApiBase() {
    const saved = wx.getStorageSync("apiBase");
    return (saved || this.globalData.defaultApiBase).replace(/\/+$/, "");
  },

  setApiBase(url) {
    const clean = String(url || "").trim().replace(/\/+$/, "");
    if (!clean) return false;
    wx.setStorageSync("apiBase", clean);
    return true;
  },
});