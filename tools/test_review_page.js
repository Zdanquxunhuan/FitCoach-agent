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
assert.equal(page.data.decks[0].card.photos[0].time, "0.00");
assert.equal(page.data.sources.F001, "test.jpg");
Object.assign(report, {overallScore:0, profile:{primary:"背阔肌"}, learning:{cue:"慢慢放回"}});
assert.equal(load().hasScore, true);
assert.equal(page.data.learning.cue, "慢慢放回");
const evidence = report.highlights[0].evidence;
report.highlights = Array.from({length:7}, (_, n) => ({title:"亮点"+n, evidence}));
report.issues = Array.from({length:9}, (_, n) => ({
  suggestion:"口令"+n, id:String(n), title:"建议"+n, description:"转折时", priority:3, evidence
}));
report.focusId = "4";
assert.equal(load().decks[0].total, 7);
assert.equal(page.data.focus, "口令4");
assert.equal(page.data.decks[1].card.id, "4");
assert.equal(page.data.decks[1].total, 9);
assert.equal(page.data.decks[1].card.level, "可选练法");
const evt = (key,step) => ({currentTarget:{dataset:{key,step}}});
page.turn(evt("good",-1));
assert.equal(page.data.decks[0].index, 6);
page.turn(evt("good",1));
const swipe = (x,y) => {
  page.startSwipe({touches:[{clientX:100, clientY:100}]});
  page.endSwipe({...evt("issues"),changedTouches:[{clientX:x,clientY:y}]});
};
swipe(10,90);
assert.equal(page.data.decks[1].index, 1);
assert.equal(page.data.decks[0].index, 0);
swipe(165,260);
assert.equal(page.data.decks[1].index, 1);
page.showEvidence(evt("issues"));
assert.equal(page.data.panel.title, "建议0");
page.dismiss();
assert.equal(page.data.panel, null);
swipe(170,100);
assert.equal(page.data.decks[1].index, 0);
delete report.focusId;
report.summary = "整体平稳；下一组放慢回程。";
assert.equal(load().focus, "放慢回程。");
assert.equal(page.data.summary, "整体平稳。");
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
assert.deepEqual(page.data.decks, []);
assert.equal(page.data.checks.length, 1);
report.hintCheck = {status:"technique_deviation", frameIds:["F001"], reason:"屈肘幅度较大"};
assert.equal(load().blocked, false);
assert.equal(page.data.opened.verify, true);
assert.equal(page.data.reason, "屈肘幅度较大");
assert.equal(page.data.decks.length, 2);
report.hintCheck = {status:"uncertain", frameIds:[], reason:"手部被遮挡"};
assert.equal(load().blocked, true);
assert.equal(page.data.reason, "手部被遮挡");
assert.equal(page.data.decks.length, 0);
