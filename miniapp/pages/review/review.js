const reviews = require("../../utils/reviews");

Page({
  data: { opened: {}, ready: false },
  onLoad({ id }) {
    const saved = reviews.read(id);
    if (!saved) return;
    const { report: r, pictures, hint, temporary, label } = saved;
    const check = r.hintCheck;
    const deviation = !!hint && !!check && check.status === "technique_deviation";
    const blocked = !!hint && !deviation && (!check || check.status !== "match");
    const profile = blocked ? {} : r.profile || {};
    const ratings = blocked ? [] : r.ratings || [];
    const score = blocked ? null : r.overallScore;
    // Keep temporary base64 images out of repeated card and rep bindings.
    this.pictures = pictures;
    const picture = (frameId, caption) => ({ frameId, caption, time:pictures[frameId].time });
    const evidence = card => card.evidence.map(e => picture(e.frameId, e.caption));
    const withTimes = text => text.replace(/F[0-9]+/g, id =>
      pictures[id] ? "（" + pictures[id].time + " 秒）" : id);
    const issues = blocked ? [] : r.issues.map(i => ({
      ...i, description:withTimes(i.description), photos: evidence(i), level: ["", "优先尝试", "优化空间", "可选练法"][i.priority]
    }));
    const good = blocked ? [] : r.highlights.map(h => ({title:h.title, description:h.description || "", photos:evidence(h)}));
    const selected = issues.findIndex(i => i.id === r.focusId);
    if (selected > 0) issues.unshift(issues.splice(selected, 1)[0]);
    let summary = blocked ? "" : r.summary || "";
    let focus = "";
    if (issues.length) {
      // Earlier reports often included the next-set cue in the summary.
      const old = !r.focusId && summary.match(/^(.+?)[；。]下一组(.+)$/);
      if (old) summary = old[1] + "。";
      focus = old ? old[2] : issues[0].suggestion;
    }
    this.groups = { good, issues };
    const decks = Object.keys(this.groups).filter(k => this.groups[k].length)
      .map(k => this.deck(k, 0));
    const sources = {};
    if (!temporary) Object.keys(pictures).forEach(id => { sources[id] = pictures[id].src; });
    this.setData({
      sources,
      profile, ratings, hasScore:Number.isInteger(score), score:Number.isInteger(score) ? score : null,
      tempo:blocked ? [] : r.tempo || [], learning:blocked ? null : r.learning || null,
      facts:[["别名",profile.alias],["辅助肌群",profile.secondary],["动作类型",profile.type],["训练目的",profile.purpose]]
        .filter(pair => pair[1]).map(([name,value]) => ({name,value})),
      ready:true, hint, label, temporary, blocked, decks, focus, panel:null, enlarged:"",
      title: blocked ? "动作待确认" : saved.title,
      summary, basis: blocked ? "" : r.basis,
      question: blocked ? "" : r.question, limitation:r.limitation,
      verdict: blocked ? (check && check.status === "mismatch" ? "与画面不符，请核对名称" : "画面不足，请核对动作") : (deviation ? "动作相符，有细节可调整" : "与画面相符"),
      reason: check ? check.reason : "",
      checks: check ? check.frameIds.map(f => picture(f, "核对画面")) : [],
      reps: r.reps.map(rep => rep.map((f,i) => picture(f, ["起点","转折","返回"][i]))),
      parts: r.partial.map(p => ({ text:p.description, photos:p.frameIds.map(f => picture(f,"残段")) })),
      opened: { verify:blocked || deviation }
    });
  },
  deck(key, index) {
    const cards = this.groups[key];
    return { key, name:key === "good" ? "值得保持" : "下一组试试",
      index, total:cards.length, card:cards[index],
      dots:cards.length <= 7 ? cards.map((_, i) => i) : [] };
  },
  move(key, step) {
    const decks = this.data.decks.map(d => {
      if (d.key !== key || d.total < 2) return d;
      return this.deck(key, (d.index + step + d.total) % d.total);
    });
    this.setData({ decks });
  },
  turn(e) {
    const { key, step } = e.currentTarget.dataset;
    this.move(key, Number(step));
  },
  startSwipe(e) {
    this.start = e.touches.length === 1 ? e.touches[0] : null;
  },
  cancelSwipe() { this.start = null; },
  endSwipe(e) {
    const start = this.start;
    this.start = null;
    if (!start || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - start.clientX;
    const dy = e.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > 1.5 * Math.abs(dy))
      this.move(e.currentTarget.dataset.key, dx < 0 ? 1 : -1);
  },
  showEvidence(e) {
    const deck = this.data.decks.find(d => d.key === e.currentTarget.dataset.key);
    if (deck) this.setData({ panel:deck.card });
  },
  dismiss() { this.setData({ panel:null }); },
  noop() {},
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
