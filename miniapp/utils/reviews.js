const KEY = "singleReviewsV1";
const folder = id => wx.env.USER_DATA_PATH + "/review-" + id;
let latest;

function list() {
  return wx.getStorageSync(KEY) || [];
}

function remove(id) {
  if (!/^\d+$/.test(id)) return;
  try { wx.getFileSystemManager().rmdirSync(folder(id), true); } catch (_) {}
}

function save({ report, hint, frames }) {
  const fs = wx.getFileSystemManager();
  const id = String(Date.now());
  const entry = {
    id, title: report.action || "动作待确认",
    label: report.count == null ? "次数待确认" : "AI 估计 " + report.count + " 次",
    date: new Date().toLocaleString()
  };
  const pictures = {};
  latest = { ...entry, report, hint, pictures, temporary: true };
  try {
    fs.mkdirSync(folder(id));
    Object.keys(frames).forEach(key => {
      if (!/^F\d+$/.test(key)) throw Error("frame");
      const src = folder(id) + "/" + key + ".jpg";
      fs.writeFileSync(src, frames[key].jpg, "base64");
      pictures[key] = { src, time: frames[key].time.toFixed(2) };
    });
    fs.writeFileSync(folder(id) + "/data.json", JSON.stringify({...latest, temporary:false}), "utf8");
    const items = [entry, ...list()];
    wx.setStorageSync(KEY, items.slice(0, 10));
    latest.temporary = false;
    items.slice(10).forEach(item => remove(item.id));
  } catch (_) {
    remove(id);
    Object.keys(frames).forEach(key => {
      pictures[key] = { src: "data:image/jpeg;base64," + frames[key].jpg, time: frames[key].time.toFixed(2) };
    });
  }
  return id;
}

function read(id) {
  if (latest && latest.id === id) return latest;
  if (!/^\d+$/.test(id)) return null;
  try {
    return JSON.parse(wx.getFileSystemManager().readFileSync(folder(id) + "/data.json", "utf8"));
  } catch (_) { return null; }
}

module.exports = { save, list, read };
