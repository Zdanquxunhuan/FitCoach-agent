// Run with node --test tools/miniapp-history.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const history = require("../miniapp/utils/history");
const store = new Map();
global.getApp = () => ({
  getApiBase: () => "https://example.invalid",
  resolveApiBase: () => Promise.resolve("https://example.invalid"),
});
global.wx = {
  getStorageSync: key => store.get(key),
  setStorageSync: (key,value) => store.set(key,value),
  request: opts => opts.success({statusCode:404}),
  setNavigationBarTitle() {}
};

function report(id, grade = "待改善", action = "row") {
  return {
    analysis_id:id, action, rep_count:4, quality:{visibility:0.9},
    report:{action_name:action,checks:[{label:"躯干稳定性",grade}]}
  };
}

function page(name) {
  let instance;
  global.Page = p => { instance = p; };
  require("../miniapp/pages/"+name+"/"+name);
  instance.setData = (patch,done) => {
    Object.assign(instance.data,patch);
    if (done) done();
  };
  return instance;
}

test("migrate, group and order two selected reports regardless of tap order", () => {
  store.clear();
  store.set("lastReport",report("first"));
  history.save(report("later"));
  history.save(report("later"));
  history.save(report("third"));
  history.save(report("other","待改善","pulldown"));
  const p = page("records");
  p.onLoad({action:"row"});
  p.onShow();
  assert.equal(p.data.items.length,3);
  for (const id of ["first","later","third"]) p.pick({currentTarget:{dataset:{id}}});
  assert.deepEqual(p.data.selected,["later","first"]);
  p.select(["other","later"]);
  assert.deepEqual(p.data.selected,["later"]);
});

test("expired IDs use local grades, blocked submissions keep progress, completion permits new challenge",async () => {
  store.clear();
  const base = report("baseline");
  history.save(base);
  history.start(base);
  history.start(report("another"));
  assert.equal(history.jobs().length,1);
  const p = page("challenge");
  global.getCurrentPages = () => [];
  p.onLoad({id:"baseline"});
  p.onShow();
  let next = report("blocked","良好");
  next.quality.visibility = 0.4;
  wx.uploadFile = opts => opts.success({statusCode:200,data:JSON.stringify(next)});
  await p.runVerify("mock");
  assert.equal(p.data.error,"");
  assert.equal(p.data.result.simple.blocked,true);
  assert.equal(p.data.challenge.finished,false);
  next = report("success","良好");
  await p.runVerify("mock");
  assert.equal(p.data.challenge.finished,true);
  assert.equal(history.jobs()[0].lastCompared,"success");
  history.start(report("new"));
  assert.equal(history.jobs().length,2);
});
