// Import des nouvelles recettes (PDF ou photos) d'un dossier vers recipes.json.
// Usage : node tools/import-recipes.mjs <fichier ou dossier>... [--write]
//   Sans --write : affiche ce qui serait ajouté (brouillon JSON dans tools/import-draft.json).
//   Avec --write : ajoute les recettes du brouillon (éventuellement corrigé à la main) à recipes.json
//                  et note les fichiers traités dans tools/import-log.json.
// Les photos sont lues avec la commande `tesseract` (OCR, langue fra) si elle est installée.
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";
import { fileURLToPath, pathToFileURL } from "url";
import { extractItems, parseRecipeItems, parseRecipeText, itemsToText } from "../pdfimport.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RECIPES = path.join(ROOT, "recipes.json");
const LOG = path.join(ROOT, "tools", "import-log.json");
const DRAFT = path.join(ROOT, "tools", "import-draft.json");
const args = process.argv.slice(2);
const write = args.includes("--write");

const norm = s => String(s || "").toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const slug = s => norm(s).replace(/ /g, "-").slice(0, 50);
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const recipes = readJSON(RECIPES, []);
const log = readJSON(LOG, { files: {} });

if (write) {
  const draft = readJSON(DRAFT, []);
  let added = 0;
  for (const d of draft) {
    const { _file, _key, _warnings, ...r } = d;
    if (recipes.some(x => norm(x.name) === norm(r.name))) { console.log("déjà présente :", r.name); }
    else { recipes.push(r); added++; console.log("ajoutée :", r.name); }
    if (_key) log.files[_key] = { name: r.name, date: new Date().toISOString().slice(0, 10) };
  }
  fs.writeFileSync(RECIPES, JSON.stringify(recipes, null, 2) + "\n");
  fs.writeFileSync(LOG, JSON.stringify(log, null, 2) + "\n");
  fs.rmSync(DRAFT, { force: true });
  console.log(`\n${added} recette(s) ajoutée(s), ${recipes.length} au total.`);
  process.exit(0);
}

async function loadPdfjs() {
  for (const p of ["/opt/npm-tools/node_modules/pdfjs-dist/legacy/build/pdf.mjs", path.join(ROOT, "lib", "pdf.min.mjs")]) {
    if (fs.existsSync(p)) return import(pathToFileURL(p).href);
  }
  throw new Error("pdf.js introuvable");
}

const files = [];
for (const a of args.filter(a => !a.startsWith("--"))) {
  const st = fs.statSync(a);
  if (st.isDirectory()) for (const f of fs.readdirSync(a)) files.push(path.join(a, f));
  else files.push(a);
}
const wanted = files.filter(f => /\.(pdf|jpe?g|png|webp|heic)$/i.test(f));
const pdfjs = wanted.some(f => /\.pdf$/i.test(f)) ? await loadPdfjs() : null;
const draft = [], skipped = [];
for (const f of wanted) {
  const st = fs.statSync(f);
  // Clé = nom du fichier + taille : un fichier déjà traité n'est pas relu, même s'il a été recopié ailleurs.
  const key = path.basename(f).replace(/^[0-9a-f]{8}-/, "") + ":" + st.size;
  if (log.files[key]) { skipped.push(`${path.basename(f)} (déjà traité : ${log.files[key].name})`); continue; }
  let r;
  try {
    if (/\.pdf$/i.test(f)) {
      const pages = await extractItems(pdfjs, new Uint8Array(fs.readFileSync(f)));
      r = parseRecipeItems(pages);
      if (!r.ingredients.length) r = parseRecipeText(itemsToText(pages));
    } else {
      const txt = execFileSync("tesseract", [f, "-", "-l", "fra"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      r = parseRecipeText(txt);
    }
  } catch (e) { skipped.push(`${path.basename(f)} (illisible : ${e.message})`); continue; }
  if (!r || !r.name || !r.ingredients.length) { skipped.push(`${path.basename(f)} (aucune recette trouvée)`); continue; }
  if (recipes.some(x => norm(x.name) === norm(r.name))) {
    skipped.push(`${path.basename(f)} (recette déjà au carnet : ${r.name})`);
    log.files[key] = { name: r.name, date: new Date().toISOString().slice(0, 10), duplicate: true };
    continue;
  }
  const warnings = r.ingredients.filter(i => i.qty !== null && !i.unit && /s$/.test(i.name) && i.qty === 1).map(i => `« ${i.qty} ${i.name} »`);
  draft.push({
    _file: path.basename(f), _key: key, _warnings: warnings,
    id: "wc-" + slug(r.name), name: r.name, servings: r.servings, category: /^soupe|velout/i.test(r.name) ? "Soupe" : "",
    prepTime: r.prepTime, ingredients: r.ingredients, steps: r.steps,
    notes: [r.notes, "Importée de " + path.basename(f) + "."].filter(Boolean).join("\n"),
  });
}
fs.writeFileSync(LOG, JSON.stringify(log, null, 2) + "\n");
fs.writeFileSync(DRAFT, JSON.stringify(draft, null, 2) + "\n");
console.log(`${draft.length} nouvelle(s) recette(s) dans tools/import-draft.json`);
for (const d of draft) console.log(`- ${d.name} (${d._file}) : ${d.ingredients.length} ingrédients, ${d.steps.length} étapes${d._warnings.length ? " — à vérifier : " + d._warnings.join(", ") : ""}`);
if (skipped.length) console.log("\nIgnorés :\n- " + skipped.join("\n- "));
