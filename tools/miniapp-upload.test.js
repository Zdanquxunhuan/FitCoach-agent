const test = require("node:test");
const assert = require("node:assert/strict");

let app, page, platform;
const store = new Map();
const local = "http://127.0.0.1:8100";
global.App = config => { app = config; };
global.Page = config => { page = config; };
global.getApp = () => app;
global.wx = {
  getDeviceInfo: () => ({platform}),
  getStorageSync: key => store.get(key),
  setStorageSync: (key, value) => store.set(key, value),
  setNavigationBarTitle() {}
};
require("../miniapp/app");
require("../miniapp/pages/index/index");
page.setData = patch => Object.assign(page.data, patch);

test("simulator bypasses default tunnel without overwriting phone or custom endpoints", () => {
  platform = "devtools";
  assert.equal(app.getApiBase(), local);
  const remote = app.globalData.defaultApiBase;
  store.set("apiBase", remote + "/");
  assert.equal(app.getApiBase(), local);
  store.set("apiBase", "https://custom.example");
  assert.equal(app.getApiBase(), "https://custom.example");
  app.setApiBase(local + "/");
  assert.equal(app.getApiBase(), local);
  platform = "ios";
  assert.equal(app.getApiBase(), "https://custom.example");
  store.clear();
  assert.equal(app.getApiBase(), remote);
});

test("socket hang up allows manual retry using the same file without creating a record", () => {
  platform = "devtools";
  const requests = [];
  wx.uploadFile = options => {
    requests.push(options);
    return {onProgressUpdate() {}};
  };
  page.upload("compressed.mp4", 1024);
  requests[0].fail({errMsg:"uploadFile:fail Error: socket hang up"});
  assert.equal(page.data.busy, false);
  assert.equal(page.data.canRetry, true);
  assert.match(page.data.error, /8100/);
  page.retryUpload();
  page.retryUpload();
  assert.equal(requests.length, 2);
  for (const r of requests) {
    assert.equal(r.url, local + "/api/v1/analyses");
    assert.equal(r.filePath, "compressed.mp4");
    assert.equal(r.formData.action, "auto");
  }
  requests[1].success({statusCode:200,data:JSON.stringify({
    analysis_id:"test", report:{action_name:"坐姿划船"}, detected:{action:"row",name:"坐姿划船"}
  })});
  assert.equal(page.data.pending.name, "坐姿划船");
  assert.equal(page.data.canRetry, false);
  assert.equal(store.size, 0);
});

test("small clips retain original quality and curl equipment needs confirmation", () => {
  let request;
  wx.compressVideo = () => assert.fail("small video should not be recompressed");
  wx.uploadFile = opts => { request = opts; return {onProgressUpdate() {}}; };
  page.compressThenUpload("small.mp4", 800000);
  assert.equal(request.filePath, "small.mp4");
  assert.equal(request.formData.action, "auto");
  request.success({statusCode:200,data:JSON.stringify({
    analysis_id:"curl", action:"curl_barbell", report:{}, detected:{
      action:"curl_barbell", family:"curl", name:"弯举", ambiguous:"请确认器械"
    }
  })});
  assert.equal(page.data.pending.chooseGear, true);
  wx.showToast = () => {};
  wx.showActionSheet = opts => opts.success({tapIndex:2});
  page.confirmPending();
  assert.equal(page.data.pending, null);
  assert.equal(store.size, 0);
});
