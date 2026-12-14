const test = require("node:test");
const assert = require("node:assert/strict");
const evidence = require("../miniapp/utils/evidence");
const history = require("../miniapp/utils/history");
const labels = ["上次","本次"];
const store = new Map();
global.wx = {
  getStorageSync:k => store.get(k),
  setStorageSync:(k,v) => store.set(k,v),
  removeStorageSync:k => store.delete(k)
};
function record(id, seconds) {
  const frame = elapsed => ({elapsed,time:2+elapsed,jpeg:"abc"});
  return {analysis_id:id,action:"reverse_fly",report:{action_name:"反向飞鸟"},
    reps:seconds.map(down_s => ({down_s})),
    evidence:{rep:2,frames:{peak:frame(0),early:frame(.25),halfSecond:frame(.5),end:frame(seconds[1])}}};
}
test("representative frame times and whole-group duration bars are independent", () => {
  const reports = [record("a",[.7,.9]),record("b",[1.5,1.3])];
  const pair = reports.map(x => x.evidence);
  const model = evidence.build(reports,pair,labels,"离心控制");
  assert.equal(model.phases[model.index].key,"halfSecond");
  assert.equal(model.phases[model.index].pair[0].time,"2.50");
  assert.deepEqual(model.bars.map(x => x.value),["0.80","1.40"]);
  assert.equal(model.headline,model.change);
  assert.match(model.change,/多用0.60/);
  delete pair[1].frames.halfSecond;
  const short = evidence.build(reports,pair,labels,"离心控制");
  assert.equal(short.phases[short.index].key,"early");
  assert.equal(evidence.build(reports,pair,labels,"顶端幅度").index,0);
});
test("image cache expires without removing reports, blocked pairs never show images", () => {
  store.clear();
  for (let i=0;i<17;i++) history.save(record(String(i),[.7,.8]));
  assert.equal(history.get("0").evidence,undefined);
  const cmp = {simple:{rows:[]}};
  assert.equal(evidence.load(["0","16"],cmp,labels).phases.length,0);
  assert.equal(evidence.load(["1","16"],cmp,labels).phases.length,4);
  cmp.simple.blocked=true;
  assert.equal(evidence.load(["1","16"],cmp,labels),null);
});
test("missing rep times do not create invented bars", () => {
  assert.deepEqual(evidence.build([{},{}],[null,null],labels,"").bars,[]);
});
