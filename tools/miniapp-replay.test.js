const test = require("node:test");
const assert = require("node:assert/strict");
const history = require("../miniapp/utils/history");
const app = {globalData:{lastClip:{id:"row1",path:"local.mp4"}}};
const store = new Map();
const events = [];
let page;
global.getApp = () => app;
global.Page = config => {page = config;};
global.wx = {
  getStorageSync:key => store.get(key),
  setStorageSync:(key,value) => store.set(key,value),
  pageScrollTo() {},
  createVideoContext:() => ({
    seek:t => events.push(t), playbackRate:r => events.push(r),
    play:() => events.push("play"), pause:() => events.push("pause")
  })
};
require("../miniapp/pages/report/report");
page.setData = patch => Object.assign(page.data,patch);

test("review seeks to the chosen cycle and pauses at the end", () => {
  history.save({analysis_id:"row1",action:"row",rep_count:2,
    report:{action_name:"坐姿划船",issues:[{title:"回放",body:"第 2 次需关注"}]},
    reps:[{t_start:0.23,t_bottom_next:2.4},{t_start:2.4,t_bottom_next:4.03,flags:["离心控制"]}]
  });
  page.onLoad({id:"row1"});
  assert.equal(page.data.cueBody,"第 2 次需关注");
  assert.equal(page.data.cycles[1].label,"离心控制");
  page.speed();
  page.replay({currentTarget:{dataset:{i:1}}});
  page.checkEnd({detail:{currentTime:3.9}});
  assert.deepEqual(events,[0.5,2.4,0.5,"play"]);
  page.checkEnd({detail:{currentTime:4.05}});
  assert.equal(events.at(-1),"pause");
  assert.equal(page.data.activeCycle,-1);
});

test("previous reports do not play the newest clip", () => {
  app.globalData.lastClip = {id:"different",path:"other.mp4"};
  page.onLoad({id:"row1"});
  assert.equal(page.data.clip,"");
  assert.equal(page.data.cycles.length,2);
});
