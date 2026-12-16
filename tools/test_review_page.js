// Run with Node. Exercise the actual miniapp page without a camera or network.
const assert = require("node:assert/strict");
const reviews = require("../miniapp/utils/reviews");
let page;
global.Page = definition => { page = definition; };
require("../miniapp/pages/review/review");
page.setData = patch => Object.assign(page.data, patch);
const report = {
  highlights:[{title:"稳定", evidence:[{frameId:"F001", caption:"起点"}]}],
  issues:[], reps:[], partial:[], summary:"总评"
};
const saved = {report, title:"下压", pictures:{F001:{time:"0.00", src:"test.jpg"}}};
reviews.read = () => saved;
const load = () => { page.onLoad({id:"1"}); return page.data; };
assert.equal(load().hasScore, false);
assert.equal(page.data.good[0].photos[0].time, "0.00");
assert.equal(page.data.sources.F001, "test.jpg");
Object.assign(report, {overallScore:0, profile:{primary:"背阔肌"}, learning:{cue:"慢慢放回"}});
assert.equal(load().hasScore, true);
assert.equal(page.data.learning.cue, "慢慢放回");
const evidence = report.highlights[0].evidence;
report.highlights = Array.from({length:7}, (_, n) => ({title:"亮点"+n, evidence}));
report.issues = Array.from({length:9}, (_, n) => ({
  id:String(n), title:"建议"+n, description:"转折时", priority:3, evidence
}));
assert.equal(load().good.length, 7);
assert.equal(page.data.issues.length, 9);
assert.equal(page.data.issues[0].level, "可选练法");
saved.temporary = true;
assert.deepEqual(load().sources, {});
page.zoom({currentTarget:{dataset:{id:"F001"}}});
assert.equal(page.data.enlarged, "test.jpg");
page.close();
saved.hint = "其他动作";
report.hintCheck = {status:"mismatch", frameIds:["F001"]};
assert.equal(load().blocked, true);
assert.equal(page.data.hasScore, false);
assert.equal(page.data.learning, null);
assert.deepEqual(page.data.profile, {});
assert.deepEqual(page.data.good, []);
assert.equal(page.data.checks.length, 1);
