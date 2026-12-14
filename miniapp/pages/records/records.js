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
    apiBase: "",
    records: [],
    challengeName: "",
    challengePercent: 0,
    challengeProgress: "",
    hasChallenge: false,
    challenge: null,
  },

onShow() {
    this.setData({ apiBase: getApp().getApiBase() });
    this.loadRecords();
  },

  editApiBase() {
    const app = getApp();
    wx.showModal({
      title: "接口地址",
      editable: true,
      placeholderText: "https://xxxx.loca.lt",
      content: this.data.apiBase,
      success: (r) => {
        if (!r.confirm) return;
        if (app.setApiBase(r.content)) {
          this.setData({ apiBase: app.getApiBase() });
          wx.showToast({ title: "已更新", icon: "none" });
        }
      },
    });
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
    let percent = 0;
    let progress = "";
    let name = "";
    if (ch && ch.goals && ch.goals.length) {
      const done = ch.goals.filter((g) => g.done).length;
      percent = Math.round((done / ch.goals.length) * 100);
      progress = "已达成 " + done + " / " + ch.goals.length + " 项改善目标";
      name = ch.actionName || "";
    }
    this.setData({
      records,
      hasChallenge: !!(ch && ch.goals && ch.goals.length),
      challengeName: name,
      challengePercent: percent,
      challengeProgress: progress,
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