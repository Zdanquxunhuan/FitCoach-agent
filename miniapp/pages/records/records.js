const SHORT = {
  curl_barbell: "弯举",
  curl_cable: "绳索",
  row: "划船",
  pulldown: "下拉",
  reverse_fly: "飞鸟",
};

const ACTION_KEYS = {
  站姿杠铃弯举: "curl_barbell",
  绳索弯举: "curl_cable",
  坐姿划船: "row",
  双臂独立式器械高位下拉: "pulldown",
  龙门架站姿反向飞鸟: "reverse_fly",
};

Page({
  data: {
    records: [],
    hasChallenge: false,
    challenge: null,
  },

  onShow() {
    this.loadRecords();
  },

  loadRecords() {
    const records = [];
    const last = wx.getStorageSync("lastReport");
    if (last && last.report) {
      const key = ACTION_KEYS[last.report.action_name] || last.action || "";
      records.push({
        action: key,
        name: last.report.action_name,
        short: SHORT[key] || "动作",
        count: 1,
        canCompare: false,
      });
    }

    const ch = wx.getStorageSync("fitcoach_challenge");
    this.setData({
      records,
      hasChallenge: !!(ch && ch.goals && ch.goals.length),
      challenge: ch || null,
    });
  },

  viewRecord(e) {
    const item = this.data.records[Number(e.currentTarget.dataset.index)];
    if (!item) return;
    wx.navigateTo({ url: "/pages/report/report" });
  },

  goChallenge() {
    wx.navigateTo({ url: "/pages/challenge/challenge" });
  },

  goHome() {
    wx.navigateBack({
      fail: () => wx.redirectTo({ url: "/pages/index/index" }),
    });
  },
});