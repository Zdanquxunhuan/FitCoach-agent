// node tools/test_picker.js
const assert = require("node:assert/strict");
const picker = require("../miniapp/utils/exercisePicker");
const reviews = require("../miniapp/utils/reviews");
assert.equal(picker.groups.flatMap(group => picker.options("", group)).length,16);
assert.deepEqual(picker.options("后束","胸部"),["龙门架站姿反向飞鸟"]);
assert.deepEqual(picker.recent(["面拉","绳索面拉","动作待确认","坐姿划船","高位下拉","卷腹"]
  .map(title => ({title}))),["绳索面拉","坐姿划船","高位下拉"]);
let page, sent = [];
global.Page = def => { page = def; };
global.wx = {
  getVideoInfo: req => req.success({duration:7}),
  uploadFile(req) {
    sent.push(req.formData.hint);
    return {onProgressUpdate() {}};
  }
};
reviews.list = () => [{title:"面拉"}];
require("../miniapp/pages/index/index");
page.setData = patch => Object.assign(page.data,patch);
const event = name => ({currentTarget:{dataset:{name}},detail:{value:name}});
page.inspect("a.mp4");
assert.deepEqual(page.data.recent,["绳索面拉"]);
page.choose(event("绳索面拉"));
page.browse();
page.filterGroup(event("肩部"));
assert(page.data.options.includes("龙门架站姿反向飞鸟"));
page.search(event("弯举"));
assert.equal(page.data.options.length,3);
page.submit();
assert.deepEqual(sent,[]);
page.cancelChoice();
assert.equal(page.data.hint,"绳索面拉");
page.browse();
page.search(event("反向飞鸟"));
page.custom();
page.submit();
page.submit();
assert.deepEqual(sent,["反向飞鸟"]);
page.fail("重试");
page.browse();
page.search(event("  保加利亚分腿蹲 "));
page.custom();
assert.equal(page.data.hint,"保加利亚分腿蹲");
page.automatic();
page.submit();
assert.equal(sent[1],"");
page.fail("重试");
page.choose(event("杠铃弯举"));
page.inspect("b.mp4");
assert.equal(page.data.hint,"");
