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
  setNavigationBarTitle() {},
  request: options => options.fail({errMsg:"request:fail no probe stub"}),
};
require("../miniapp/app");
require("../miniapp/pages/index/index");
page.setData = patch => Object.assign(page.data, patch);

/** 每个用例从“还没探测过接口”开始 */
function reset() {
  store.clear();
  app.globalData.resolvedApiBase = "";
}

test("simulator bypasses default tunnel without overwriting phone or custom endpoints", () => {
  platform = "devtools";
  reset();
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

test("真机和真机调试先探测到电脑上的本机服务就直接用它", async () => {
  platform = "android";
  reset();
  const probed = [];
  wx.request = options => {
    probed.push(options.url);
    if (options.url === local + "/healthz") return options.success({statusCode:200, data:{ok:true}});
    return options.fail({errMsg:"request:fail timeout"});
  };
  assert.equal(await app.resolveApiBase(), local);
  assert.deepEqual(probed, [local + "/healthz"]);

  const requests = [];
  wx.uploadFile = options => { requests.push(options); return {onProgressUpdate() {}}; };
  await page.upload("clip.mp4", 1000);
  assert.equal(requests[0].url, local + "/api/v1/analyses");
});

test("真机访问不到 127.0.0.1 时改用这台电脑的局域网地址", async () => {
  platform = "ios";
  reset();
  const lan = app.globalData.lanApiBase;
  const probed = [];
  wx.request = options => {
    probed.push(options.url);
    if (options.url === lan + "/healthz") return options.success({statusCode:200, data:{ok:true}});
    return options.fail({errMsg:"request:fail"});
  };
  assert.equal(await app.resolveApiBase(), lan);
  assert.deepEqual(probed, [local + "/healthz", lan + "/healthz"]);

  const requests = [];
  wx.uploadFile = options => { requests.push(options); return {onProgressUpdate() {}}; };
  await page.upload("clip.mp4", 1000);
  assert.equal(requests[0].url, lan + "/api/v1/analyses");
  assert.equal(app.getApiBase(), lan);
});

test("都探测不到时保留原地址，报错里带出正在用的接口", async () => {
  platform = "android";
  reset();
  wx.request = options => options.fail({errMsg:"request:fail"});
  const remote = app.globalData.defaultApiBase;
  assert.equal(await app.resolveApiBase(), remote);

  const requests = [];
  wx.uploadFile = options => { requests.push(options); return {onProgressUpdate() {}}; };
  await page.upload("clip.mp4", 1000);
  assert.equal(requests[0].url, remote + "/api/v1/analyses");
  requests[0].success({statusCode:503, data:"<html>503 Service Unavailable</html>"});
  assert.match(page.data.error, /503/);
  assert.ok(page.data.error.indexOf(remote) >= 0, "报错要显示实际请求的接口地址：" + page.data.error);
});

test("socket hang up allows manual retry using the same file without creating a record", async () => {
  platform = "devtools";
  reset();
  wx.request = options => {
    if (options.url === local + "/healthz") return options.success({statusCode:200, data:{ok:true}});
    return options.fail({errMsg:"request:fail"});
  };
  const requests = [];
  wx.uploadFile = options => {
    requests.push(options);
    return {onProgressUpdate() {}};
  };
  await page.upload("compressed.mp4", 1024);
  requests[0].fail({errMsg:"uploadFile:fail Error: socket hang up"});
  assert.equal(page.data.busy, false);
  assert.equal(page.data.canRetry, true);
  assert.match(page.data.error, /8100/);
  page.retryUpload();
  page.retryUpload();
  await new Promise(resolve => setImmediate(resolve));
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

test("small clips retain original quality and curl equipment needs confirmation", async () => {
  platform = "devtools";
  reset();
  let request;
  wx.request = options => {
    if (options.url === local + "/healthz") return options.success({statusCode:200, data:{ok:true}});
    return options.fail({errMsg:"request:fail"});
  };
  wx.compressVideo = () => assert.fail("small video should not be recompressed");
  wx.uploadFile = opts => { request = opts; return {onProgressUpdate() {}}; };
  await page.compressThenUpload("small.mp4", 800000);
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
