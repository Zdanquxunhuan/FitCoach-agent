const reviews = require("../../utils/reviews");

Page({
  data: { opened: {}, ready: false },
  onLoad({ id }) {
    const saved = reviews.read(id);
    if (!saved) return;
    const { report: r, pictures, hint, temporary, label } = saved;
    const check = r.hintCheck;
    const blocked = !!hint && (!check || check.status !== "match");
    const picture = (frameId, caption) => ({ frameId, caption, ...pictures[frameId] });
    const evidence = card => card.evidence.map(e => picture(e.frameId, e.caption));
    const issues = blocked ? [] : r.issues.map(i => ({
      ...i, photos: evidence(i), level: ["", "优先改善", "建议改善", "进阶优化"][i.priority]
    }));
    const good = blocked ? [] : r.highlights.map(h => ({title:h.title, photos:evidence(h)}));
    this.setData({
      ready:true, hint, label, temporary, blocked, good, issues,
      title: blocked ? "动作待确认" : saved.title,
      summary: blocked ? "" : r.summary, basis: blocked ? "" : r.basis,
      question: blocked ? "" : r.question, limitation:r.limitation,
      verdict: blocked ? (check && check.status === "mismatch" ? "与画面不符，请核对名称" : "画面不足，请核对动作") : "与画面相符",
      reason: !blocked && check ? check.reason : "",
      checks: check ? check.frameIds.map(f => picture(f, "核对画面")) : [],
      reps: r.reps.map(rep => rep.map((f,i) => picture(f, ["起点","转折","返回"][i]))),
      parts: r.partial.map(p => ({ text:p.description, photos:p.frameIds.map(f => picture(f,"残段")) })),
      opened: { i0: !!issues.length, h0: !issues.length, check:blocked }
    });
  },
  toggle(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ ["opened." + key]: !this.data.opened[key] });
  },
  zoom(e) {
    const src = e.currentTarget.dataset.src;
    if (this.data.temporary) this.setData({ enlarged:src });
    else wx.previewImage({ current:src, urls:[src] });
  },
  close() { this.setData({ enlarged:"" }); },
  back() { wx.navigateBack(); }
});
