const test = require("node:test");
const assert = require("node:assert/strict");
const store = new Map();
const app = {
  getApiBase:()=>"http://127.0.0.1:8100",
  resolveApiBase:()=>Promise.resolve("http://127.0.0.1:8100"),
};
global.getApp = () => app;
global.wx = {
  getStorageSync:key => store.get(key),
  setStorageSync:(key,value) => store.set(key,value)
};
let config;
global.Page = page => {config=page;};
require("../miniapp/pages/compare/compare");
const history = require("../miniapp/utils/history");
const response = {action_name:"反向飞鸟",counts:{improved:1},
  simple:{lead:"回放更稳了",rows:[{label:"离心控制"}],blocked:false}};
function setup() {
  store.clear();
  wx.request = opts => opts.success({statusCode:200,data:response});
  for (const id of ["a","b"]) {
    const frame = {jpeg:"abc",time:1,elapsed:.5};
    history.save({analysis_id:id,report:{action_name:"飞鸟"},reps:[{down_s:1}],
      evidence:{rep:1,frames:{peak:frame,halfSecond:frame}}});
  }
  return {...config,data:{...config.data},updates:[],setData(patch,done) {
    this.updates.push(patch);
    for (const [key,value] of Object.entries(patch)) {
      const [parent,child] = key.split(".");
      if (child) this.data[parent][child]=value;
      else this.data[key]=value;
    }
    if (done) done();
  }};
}

test("records open with loading text, render summary, then only one pair", async () => {
  const p=setup();
  p.onLoad({before:"a",after:"b"});
  assert.equal(p.data.fromRecords,true);
  assert.ok(p.data.busy && p.data.step);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(p.updates[1].result.simple.lead,response.simple.lead);
  assert.equal(p.updates[1].evidence,undefined);
  assert.equal(p.data.evidence.pair.length,2);
  assert.ok(p.data.evidence.phases.every(x=>!x.pair));
  const e={currentTarget:{dataset:{index:0}}};
  p.evSelect(e);
  p.evEnlarge(e);
  assert.equal(p.data.evidence.zoom.name,"上次");
  p.evUnavailable();
  assert.equal(p.data.evidence.bars.length,2);
  assert.ok(p.data.result);
});

test("missing legacy images and malformed timestamps keep text and bars", async () => {
  const p=setup();
  store.get("fitcoach_crops_a").frames.peak.time=null;
  delete store.get("fitcoach_crops_a").frames.halfSecond;
  await p.comparePair("a","b",true);
  assert.equal(p.data.evidence.pair.length,0);
  assert.equal(p.data.evidence.bars.length,2);
  assert.equal(p.data.error,"");
  store.delete("fitcoach_crops_a");
  await p.comparePair("a","b",true);
  assert.equal(p.data.result.action_name,"反向飞鸟");
});

test("failed request shows retry, incomplete expired records reject instead of hanging",async ()=>{
  const p=setup();
  wx.request=opts=>opts.fail({errMsg:"网络断开"});
  await p.comparePair("a","b",true);
  assert.equal(p.data.error,"网络断开");
  assert.equal(p.data.busy,false);
  wx.request=opts=>setImmediate(()=>opts.success({statusCode:404}));
  await p.comparePair("a","b",true);
  assert.match(p.data.error,/历史报告不完整/);
  wx.request=opts=>opts.success({statusCode:200,data:response});
  p.retry();
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(p.data.result);
  assert.equal(p.data.error,"");
});

test("all eight actions can be selected, including extension movements", () => {
  const p = setup();
  assert.equal(p.data.actions.length,8);
  for (const key of ["dip","pushdown","bench_press","row"]) {
    const i = p.data.actions.findIndex(item => item.key === key);
    p.pickAction({detail:{value:String(i)}});
    assert.equal(p.data.action,key);
    assert.equal(p.data.actionIndex,i);
  }
});
