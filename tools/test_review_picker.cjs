// Run with node tools/test_review_picker.cjs
const assert = require("node:assert/strict");
let page;
global.Page = config => { page = config; };
global.wx = {
  chooseMedia: opts => opts.success({tempFiles:[{tempFilePath:"clip.mp4", duration:7.45}]}),
  getVideoInfo: opts => opts.fail({errMsg:"simulated failure"})
};
require("../miniapp/pages/index/index.js");
page.setData = patch => Object.assign(page.data, patch);
page.pick();
assert.equal(page.data.duration, "7.45");
assert.equal(page.data.path, "clip.mp4");
assert.equal(page.data.error, "");
page.inspect("long.mp4", 10.001);
assert.equal(page.data.longPath, "long.mp4");
assert.equal(page.data.path, "");
delete wx.getVideoInfo;
page.inspect("unknown.mp4");
assert.equal(page.data.path, "unknown.mp4");
assert.equal(page.data.duration, "");
const event = (path,duration) => ({currentTarget:{dataset:{path}},detail:{duration}});
page.metadata(event("previous.mp4", 11));
assert.equal(page.data.path, "unknown.mp4");
page.metadata(event("unknown.mp4", 12));
assert.equal(page.data.longPath, "unknown.mp4");
wx.getVideoInfo = opts => opts.success({duration:10});
page.inspect("exact.mp4");
assert.equal(page.data.duration, "10.00");
assert.equal(page.data.busy, false);
