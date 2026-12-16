const reviews = require("../../utils/reviews");

Page({
  data: { opened: {}, ready: false },
  onLoad({ id }) {
    const saved = reviews.read(id);
    if (!saved) return;
    const { report: r, pictures, hint, temporary, label } = saved;
    const check = r.hintCheck;
    const blocked = !!hint && (!check || check.status !== "match");
    const profile = blocked ? {} : r.profile || {};
    const ratings = blocked ? [] : r.ratings || [];
    const score = blocked ? null : r.overallScore;
    // Keep temporary base64 images out of repeated card and rep bindings.
    this.pictures = pictures;
    const picture = (frameId, caption) => ({ frameId, caption, time:pictures[frameId].time });
    const evidence = card => card.evidence.map(e => picture(e.frameId, e.caption));
    const times = card => card.evidence.map(e => pictures[e.frameId].time).join("、") + " 秒";
    const withTimes = text => text.replace(/F[0-9]+/g, id =>
      pictures[id] ? "（" + pictures[id].time + " 秒）" : id);
    const issues = blocked ? [] : r.issues.map(i => ({
      ...i, description:withTimes(i.description), times:times(i), photos: evidence(i), level: ["", "优先改善", "建议改善", "进阶优化"][i.priority]
    }));
    const good = blocked ? [] : r.highlights.map(h => ({title:h.title, times:times(h), description:h.description || "", photos:evidence(h)}));
    const sources = {};
    if (!temporary) Object.keys(pictures).forEach(id => { sources[id] = pictures[id].src; });
    this.setData({
      sources,
      profile, ratings, hasScore:Number.isInteger(score), score:Number.isInteger(score) ? score : null,
      tempo:blocked ? [] : r.tempo || [], learning:blocked ? null : r.learning || null,
      facts:[["别名",profile.alias],["辅助肌群",profile.secondary],["动作类型",profile.type],["训练目的",profile.purpose]]
        .filter(pair => pair[1]).map(([name,value]) => ({name,value})),
      ready:true, hint, label, temporary, blocked, good, issues,
      title: blocked ? "动作待确认" : saved.title,
      summary: blocked ? "" : r.summary, basis: blocked ? "" : r.basis,
      question: blocked ? "" : r.question, limitation:r.limitation,
      verdict: blocked ? (check && check.status === "mismatch" ? "与画面不符，请核对名称" : "画面不足，请核对动作") : "与画面相符",
      reason: !blocked && check ? check.reason : "",
      checks: check ? check.frameIds.map(f => picture(f, "核对画面")) : [],
      reps: r.reps.map(rep => rep.map((f,i) => picture(f, ["起点","转折","返回"][i]))),
      parts: r.partial.map(p => ({ text:p.description, photos:p.frameIds.map(f => picture(f,"残段")) })),
      opened: { verify:blocked }
    });
  },
  toggle(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ ["opened." + key]: !this.data.opened[key] });
  },
  zoom(e) {
    const src = this.pictures[e.currentTarget.dataset.id].src;
    if (this.data.temporary) this.setData({ enlarged:src });
    else wx.previewImage({ current:src, urls:[src] });
  },
  close() { this.setData({ enlarged:"" }); },
  back() { wx.navigateBack(); }
});
