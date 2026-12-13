// Étiquettes calculées à partir des ingrédients + tirage au hasard « varié ».
// Sans dépendance au DOM : testable dans Node.

const n = s => String(s || "").toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const has = (text, words) => words.some(w => new RegExp("(^|[^a-z])" + n(w) + "(s|x)?([^a-z]|$)").test(text));

const MEATS = [
  ["Bœuf", ["boeuf", "steak", "bavette", "entrecote", "rumsteck", "boeuf hache", "viande hachee", "viande de boeuf"]],
  ["Veau", ["veau"]],
  ["Porc", ["porc", "lardon", "jambon", "bacon", "chorizo", "saucisse", "echine", "filet mignon", "pancetta", "guanciale", "andouillette", "rillette"]],
  ["Poulet", ["poulet", "volaille", "pilon", "aiguillette de poulet"]],
  ["Dinde", ["dinde"]],
  ["Agneau", ["agneau", "merguez"]],
  ["Canard", ["canard", "magret"]],
  ["Poisson", ["poisson", "saumon", "cabillaud", "thon", "colin", "truite", "sardine", "merlu", "dorade", "lieu", "maquereau", "bar", "sole", "haddock", "eglefin"]],
  ["Fruits de mer", ["crevette", "moule", "saint jacques", "saint-jacques", "calamar", "encornet", "gambas", "surimi"]],
];
const STARCHES = [
  ["Riz", ["riz", "risotto"]],
  ["Pâtes", ["pates", "pate fraiche", "spaghetti", "tagliatelle", "penne", "fusilli", "linguine", "lasagne", "coquillette", "macaroni", "farfalle", "orzo", "conchiglie", "rigatoni", "ravioli", "tortellini"]],
  ["Gnocchis", ["gnocchi"]],
  ["Nouilles", ["nouille", "udon", "soba", "ramen", "vermicelle"]],
  ["Semoule", ["semoule", "couscous"]],
  ["Pommes de terre", ["pomme de terre", "pommes de terre", "grenaille", "puree", "frite"]],
  ["Patate douce", ["patate douce"]],
  ["Quinoa", ["quinoa"]],
  ["Boulgour", ["boulgour", "boulghour"]],
  ["Légumineuses", ["lentille", "pois chiche", "haricot rouge", "haricot blanc", "flageolet"]],
  ["Pain", ["pain", "baguette", "tortilla", "wrap", "pita", "bun", "naan", "fajita"]],
];
const VEGS = [
  ["Tomate", ["tomate"]], ["Carotte", ["carotte"]], ["Poireau", ["poireau"]], ["Courgette", ["courgette"]],
  ["Aubergine", ["aubergine"]], ["Poivron", ["poivron"]], ["Épinards", ["epinard", "pousse d'epinard"]],
  ["Chou-fleur", ["chou-fleur", "chou fleur"]], ["Brocoli", ["brocoli"]], ["Chou", ["chou", "chou rouge", "chou blanc", "chou kale", "kale"]],
  ["Champignon", ["champignon", "champi"]], ["Courge", ["potiron", "courge", "butternut", "potimarron"]],
  ["Haricot vert", ["haricot vert"]], ["Petits pois", ["petit pois"]], ["Salade", ["salade", "laitue", "roquette", "mache", "mesclun"]],
  ["Concombre", ["concombre"]], ["Radis", ["radis"]], ["Navet", ["navet"]], ["Céleri", ["celeri"]], ["Fenouil", ["fenouil"]],
  ["Betterave", ["betterave"]], ["Endive", ["endive"]], ["Asperge", ["asperge"]], ["Artichaut", ["artichaut"]],
  ["Avocat", ["avocat"]], ["Maïs", ["mais"]], ["Panais", ["panais"]], ["Pak choï", ["pak choi", "bok choy"]],
];
export const SEASONS = ["Printemps", "Été", "Automne", "Hiver"];
export const QUICK_MAX = 35;
// Trop fréquents pour compter dans « même légume »
const VEG_IGNORED_FOR_VARIETY = ["Tomate", "Carotte"];

function matchAll(text, table) { return table.filter(([, words]) => has(text, words)).map(([label]) => label); }

const CACHE = new WeakMap();
export function tagsOf(r) {
  if (r && typeof r === "object" && CACHE.has(r)) return CACHE.get(r);
  const t = computeTags(r);
  if (r && typeof r === "object") CACHE.set(r, t);
  return t;
}
function computeTags(r) {
  const names = (r.ingredients || []).map(i => " " + n(i.name) + " ");
  const all = names.join("|");
  let starches = matchAll(all, STARCHES);
  if (starches.includes("Patate douce")) starches = starches.filter(s => s !== "Pommes de terre" || names.some(x => has(x, ["pomme de terre", "pommes de terre", "grenaille"])));
  if (names.every(x => !has(x, ["pain", "baguette", "tortilla", "wrap", "pita", "bun", "naan", "fajita"]) || has(x, ["pain d'epice", "chapelure"]))) starches = starches.filter(s => s !== "Pain");
  let meats = matchAll(all, MEATS);
  if (n(r.category) === "dessert") meats = ["Dessert"];
  else if (!meats.length) meats = ["Végétarien"];
  let vegs = matchAll(all, VEGS).filter(v => !(v === "Chou" && /chou[- ]fleur/.test(all)));
  // Étiquettes saisies à la main (ex. recettes importées) : elles priment sur le calcul
  const T = r.tags || {};
  if (Array.isArray(T.meats) && T.meats.length) meats = T.meats;
  if (Array.isArray(T.starches)) starches = T.starches;
  if (Array.isArray(T.vegs)) vegs = T.vegs;
  const time = Number(r.prepTime) || 0;
  const seasons = Array.isArray(r.seasons) && r.seasons.length ? r.seasons : ["Toute l'année"];
  return {
    meats, starches, vegs, seasons,
    quick: time > 0 && time <= QUICK_MAX ? ["≤ 35 min"] : time > QUICK_MAX ? ["Plus de 35 min"] : ["Temps inconnu"],
    soup: n(r.category) === "soupe" || /soupe|veloute|potage|bouillon de|minestrone|gaspacho/.test(n(r.name)),
  };
}

// Filtres : OU à l'intérieur d'un groupe, ET entre groupes. « Toute l'année » passe tous les filtres de saison.
export function matchesFilters(r, f, text = "") {
  const t = tagsOf(r);
  const grp = (vals, sel) => !sel || !sel.length || sel.some(s => vals.includes(s));
  if (!grp(t.quick, f.quick)) return false;
  if (!grp(t.meats, f.meats)) return false;
  if (!grp(t.starches, f.starches)) return false;
  if (!grp(t.vegs, f.vegs)) return false;
  if (f.seasons && f.seasons.length && !t.seasons.includes("Toute l'année") && !grp(t.seasons, f.seasons)) return false;
  const q = n(text || f.q || "");
  if (q && !(n(r.name).includes(q) || (r.ingredients || []).some(i => n(i.name).includes(q)))) return false;
  return true;
}

export function filterOptions(recipes) {
  const pick = key => [...new Set(recipes.flatMap(r => tagsOf(r)[key]))].sort((a, b) => a.localeCompare(b, "fr"));
  return {
    quick: ["≤ 35 min", "Plus de 35 min"],
    meats: pick("meats"), starches: pick("starches"), vegs: pick("vegs"),
    seasons: SEASONS,
  };
}

function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// rules : { on, soup, starch, veg, meat, quick } — 0 = sans limite (ou sans exigence pour quick)
export function canAdd(selected, cand, rules) {
  if (!rules || !rules.on) return true;
  const tc = tagsOf(cand), ts = selected.map(tagsOf);
  if (rules.soup && tc.soup && ts.filter(t => t.soup).length >= rules.soup) return false;
  const over = (vals, key, lim, ignore = []) => lim && vals.filter(v => !ignore.includes(v)).some(v => ts.filter(t => t[key].includes(v)).length >= lim);
  if (over(tc.starches, "starches", rules.starch)) return false;
  if (over(tc.vegs, "vegs", rules.veg, VEG_IGNORED_FOR_VARIETY)) return false;
  if (over(tc.meats, "meats", rules.meat, ["Végétarien", "Dessert"])) return false;
  return true;
}
const isQuick = r => tagsOf(r).quick[0] === "≤ 35 min";

// Tire `count` recettes au total (en gardant `fixed`), sans doublon, en respectant les règles si possible.
// Renvoie { picks, relaxed } : relaxed = true si les règles ont dû être assouplies.
export function drawRecipes(pool, count, rules, fixed = []) {
  const fixedIds = new Set(fixed.map(r => r.id));
  const avail = pool.filter(r => !fixedIds.has(r.id));
  count = Math.min(count, fixed.length + avail.length);
  const needQuick = rules && rules.on ? Math.min(rules.quick || 0, count) : 0;
  let best = null;
  for (let attempt = 0; attempt < 200; attempt++) {
    const order = shuffle(avail), picks = fixed.slice();
    for (const r of order) {               // d'abord les recettes rapides exigées
      if (picks.filter(isQuick).length >= needQuick || picks.length >= count) break;
      if (isQuick(r) && canAdd(picks, r, rules)) picks.push(r);
    }
    for (const r of order) {
      if (picks.length >= count) break;
      if (!picks.includes(r) && canAdd(picks, r, rules)) picks.push(r);
    }
    const ok = picks.length === count && picks.filter(isQuick).length >= needQuick;
    if (ok) return { picks, relaxed: false };
    if (!best || picks.length > best.length) best = picks;
  }
  // Pas assez de recettes pour tout respecter : on complète sans les règles
  const rest = shuffle(avail.filter(r => !best.includes(r)));
  return { picks: best.concat(rest).slice(0, count), relaxed: true };
}
