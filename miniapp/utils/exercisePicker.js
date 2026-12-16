const exercises = require("./exercises");
const groups = Array.from(new Set(exercises.map(x => x.group)));
const normalize = text => text.trim().toLowerCase();
const terms = x => [x.name, ...x.aliases];

function canonical(text) {
  const match = exercises.find(x => terms(x).some(t => normalize(t) === normalize(text)));
  return match ? match.name : text.trim();
}

function options(query, group) {
  const q = normalize(query);
  return exercises.filter(x => q
    ? terms(x).some(t => normalize(t).includes(q))
    : x.group === group
  ).map(x => x.name);
}

function recent(records) {
  const names = records.filter(r => r && typeof r.title === "string")
    .map(r => canonical(r.title)).filter(t => t && t !== "动作待确认" && t.length <= 60);
  return Array.from(new Set(names)).slice(0, 3);
}

module.exports = { groups, canonical, options, recent };
