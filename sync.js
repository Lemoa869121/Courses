// Partage du menu, de la liste, de l'avancement des recettes et des menus enregistrés entre les téléphones du foyer.
// Le tout tient dans un seul document (foyer.json, branche « donnees » du dépôt) ; chaque téléphone en garde une copie.
// Sans dépendance au DOM : testable dans Node.
//
// Règle de fusion : la dernière modification gagne, mais au plus fin possible.
//  - plan.base = moment du dernier changement « d'ensemble » du menu (tirage, recette ajoutée, portions…).
//  - plan.ts["checked:clé"] = moment où une case précise a été cochée ou décochée (idem have:, qty:).
//    Deux personnes qui cochent des articles différents en même temps ne s'écrasent donc pas.
//  - history : menus enregistrés, réunis par identifiant ; une suppression laisse une trace (deleted) qui l'emporte.
//  - progress : avancement par recette, le plus récent gagne (progressTs).

export const MAP_FIELDS = ["checked", "have", "qty"];

export function emptyDoc() {
  return { v: 1, plan: { items: [], checked: {}, have: {}, extras: [], qty: {}, base: 0, ts: {} }, history: [], progress: {}, progressTs: {} };
}

export function normDoc(d) {
  const e = emptyDoc();
  d = d && typeof d === "object" ? d : {};
  const plan = { ...e.plan, ...(d.plan || {}) };
  for (const f of MAP_FIELDS) plan[f] = { ...(plan[f] || {}) };
  plan.ts = { ...(plan.ts || {}) };
  plan.base = Number(plan.base) || 0;
  return {
    v: 1, plan,
    history: Array.isArray(d.history) ? d.history.filter(h => h && h.id) : [],
    progress: { ...(d.progress || {}) },
    progressTs: { ...(d.progressTs || {}) },
  };
}

// Plus récent de deux plans, en gardant les cases cochées après coup de l'autre côté.
export function mergePlan(a, b) {
  a = normDoc({ plan: a }).plan; b = normDoc({ plan: b }).plan;
  const [win, other] = a.base >= b.base ? [a, b] : [b, a];
  const out = JSON.parse(JSON.stringify(win));
  for (const [k, t] of Object.entries(other.ts)) {
    if (t <= out.base || t <= (out.ts[k] || 0)) continue;
    const i = k.indexOf(":"), f = k.slice(0, i), key = k.slice(i + 1);
    if (!MAP_FIELDS.includes(f)) continue;
    if (key in other[f]) out[f][key] = other[f][key]; else delete out[f][key];
    out.ts[k] = t;
  }
  for (const [k, t] of Object.entries(out.ts)) if (t <= out.base) delete out.ts[k];
  return out;
}

export function mergeHistory(a = [], b = []) {
  const map = new Map();
  for (const h of [...a, ...b]) {
    if (!h || !h.id) continue;
    const cur = map.get(h.id);
    if (!cur) map.set(h.id, h);
    else if (h.deleted && !cur.deleted) map.set(h.id, h);
    else if (!!h.deleted === !!cur.deleted && (h.at || 0) > (cur.at || 0)) map.set(h.id, h);
  }
  return [...map.values()].sort((x, y) => String(y.date || "").localeCompare(String(x.date || "")));
}

export function mergeProgress(a, b) {
  const progress = {}, progressTs = {};
  const keys = new Set([...Object.keys(a.progressTs), ...Object.keys(b.progressTs), ...Object.keys(a.progress), ...Object.keys(b.progress)]);
  for (const k of keys) {
    const ta = a.progressTs[k] || 0, tb = b.progressTs[k] || 0;
    const src = tb > ta ? b : a;
    if (src.progress[k]) progress[k] = src.progress[k];
    if (Math.max(ta, tb)) progressTs[k] = Math.max(ta, tb);
  }
  return { progress, progressTs };
}

export function mergeDoc(a, b) {
  a = normDoc(a); b = normDoc(b);
  return { v: 1, plan: mergePlan(a.plan, b.plan), history: mergeHistory(a.history, b.history), ...mergeProgress(a, b) };
}

// Changement d'ensemble du menu (remplace tout le plan).
export function stampPlan(p, now = Date.now()) {
  const out = { ...p, base: now, ts: {} };
  for (const f of MAP_FIELDS) out[f] = { ...(p[f] || {}) };
  return out;
}

// Une seule case (checked / have / qty) modifiée.
export function stampKey(p, field, key, val, now = Date.now()) {
  const out = { ...p, [field]: { ...(p[field] || {}) }, ts: { ...(p.ts || {}), [field + ":" + key]: now } };
  if (val === false || val === "" || val === null || val === undefined) delete out[field][key];
  else out[field][key] = val;
  return out;
}

// Signature d'un menu (mêmes recettes et portions) pour ne pas enregistrer deux fois le même.
export const planSig = items => (items || []).map(i => i.rid + "×" + (i.servings || "")).sort().join("|");

export const sameDoc = (a, b) => JSON.stringify(normDoc(a)) === JSON.stringify(normDoc(b));
// Menus enregistrés encore visibles (sans ceux qui ont été effacés).
export const liveHistory = h => (h || []).filter(x => !x.deleted);
