const reviews = require("../../utils/reviews");
const history = require("../../utils/history");

Page({
  data: {selected: [], action: "", items: []},

  onLoad(q) {
    this.setData({action:q.action || "", selected:q.ids ? q.ids.split(",") : []});
    if (q.action) wx.setNavigationBarTitle({title:"选择记录"});
  },

  onShow() {
    this.setData({reviews: reviews.list()});
    const all = history.records();
    const groups = [];
    all.forEach(x => {
      const group = groups.find(g => g.action === x.action);
      if (group) group.count++;
      else groups.push({action:x.action,name:x.name,count:1});
    });
    this.all = all.filter(x => x.action === this.data.action);
    this.setData({apiBase:getApp().getApiBase(), recent:all.slice(0,3), groups});
    this.select(this.data.selected);
  },

  select(ids) {
    const selected = this.all.filter(x => ids.includes(x.id)).map(x => x.id);
    const items = this.all.map(x => ({...x, chosen:selected.includes(x.id),
      tag:selected[0] === x.id ? "本次" : "上次"}));
    this.setData({items,selected});
  },

  pick(e) {
    if (this.all.length < 2) return this.open(e);
    const id = e.currentTarget.dataset.id;
    const ids = this.data.selected;
    if (ids.includes(id)) this.select(ids.filter(x => x !== id));
    else if (ids.length < 2) this.select([...ids,id]);
  },

  open(e) {
    wx.navigateTo({url:"/pages/report/report?id="+e.currentTarget.dataset.id});
  },

  run() {
    const [after,before] = this.data.selected;
    if (before) wx.navigateTo({url:"/pages/compare/compare?before="+before+"&after="+after});
  },

  editApiBase() {
    const app = getApp();
    wx.showModal({
      title: "接口地址",
      editable: true,
      placeholderText: "请输入分析服务地址",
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

});
