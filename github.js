// Lecture et écriture de recipes.json dans le dépôt GitHub, avec une clé d'accès personnelle
// (fine-grained token, droit « Contents : Read and write » sur ce seul dépôt).
// La clé reste dans le navigateur de chaque téléphone ; elle n'est jamais écrite dans le dépôt.

export const REPO = "Lemoa869121/Courses";
const FILE = "recipes.json";
const API = `https://api.github.com/repos/${REPO}/contents/${FILE}`;
// Menu, liste et menus enregistrés du foyer : sur une branche à part, pour ne pas republier le site à chaque case cochée.
export const DATA_BRANCH = "donnees";
const DATA_API = `https://api.github.com/repos/${REPO}/contents/foyer.json`;

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(String(b64).replace(/\s/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

export class GitHubError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// Une requête, réessayée deux fois si le réseau coupe (fréquent sur téléphone, surtout en 4G ou en veille).
async function call(token, url, opts = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await callOnce(token, url, opts); }
    catch (e) {
      if (e.code !== "network" || attempt >= 2) throw e;
      await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
    }
  }
}

async function callOnce(token, url, opts = {}) {
  const { allow404, ...fetchOpts } = opts;
  let res;
  try {
    res = await fetch(url, {
      ...fetchOpts,
      cache: "no-store",
      headers: { "Accept": "application/vnd.github+json", "Authorization": `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", ...(opts.headers || {}) }
    });
  } catch (e) { throw new GitHubError("network", "Pas de connexion à GitHub, réessaie dans un instant"); }
  if (res.status === 404 && allow404) return null;
  if (res.status === 401) throw new GitHubError("auth", "Clé GitHub refusée (invalide ou expirée)");
  if (res.status === 403 || res.status === 404) throw new GitHubError("forbidden", "La clé n'a pas le droit d'écrire dans le dépôt " + REPO);
  if (res.status === 409 || res.status === 422) throw new GitHubError("conflict", "Le fichier a changé entre-temps");
  if (!res.ok) throw new GitHubError("http", "Erreur GitHub " + res.status);
  // Sur iPhone, une réponse coupée en cours de route donne « Load failed » : on la traite comme une coupure réseau.
  try { return await res.json(); }
  catch (e) { throw new GitHubError("network", "Connexion à GitHub interrompue, réessaie dans un instant"); }
}

// Lit les recettes du dépôt (version la plus récente, sans attendre la mise à jour du site).
export async function readRecipes(token) {
  const data = await call(token, API + "?ref=main&t=" + Date.now());
  const list = JSON.parse(b64decode(data.content || "") || "[]");
  return { recipes: Array.isArray(list) ? list : [], sha: data.sha };
}

// Applique une modification à la liste et l'enregistre (un commit). Réessaie si quelqu'un a écrit en même temps.
export async function updateRecipes(token, change, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { recipes, sha } = await readRecipes(token);
    const next = change(recipes.slice());
    const body = JSON.stringify({ message, content: b64encode(JSON.stringify(next, null, 2) + "\n"), sha, branch: "main" });
    try {
      await call(token, API, { method: "PUT", body, headers: { "Content-Type": "application/json" } });
      return next;
    } catch (e) {
      if (e.code !== "conflict" || attempt === 2) throw e;
    }
  }
}

// Lit le document du foyer (null s'il n'existe pas encore).
export async function readFoyer(token) {
  const data = await call(token, DATA_API + "?ref=" + DATA_BRANCH + "&t=" + Date.now(), { allow404: true });
  if (!data) return { doc: null, sha: null };
  let doc = null;
  try { doc = JSON.parse(b64decode(data.content || "") || "null"); } catch (e) { doc = null; }
  return { doc, sha: data.sha };
}

// Fusionne et enregistre le document du foyer. Réessaie si l'autre téléphone a écrit en même temps.
export async function updateFoyer(token, change, message) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const { doc, sha } = await readFoyer(token);
    const next = change(doc);
    if (next === doc) return doc;
    const body = JSON.stringify({ message, content: b64encode(JSON.stringify(next) + "\n"), branch: DATA_BRANCH, ...(sha ? { sha } : {}) });
    try {
      await call(token, DATA_API, { method: "PUT", body, headers: { "Content-Type": "application/json" } });
      return next;
    } catch (e) {
      if (e.code !== "conflict" || attempt === 3) throw e;
    }
  }
}

// Vérifie que la clé peut écrire dans le dépôt.
export async function checkToken(token) {
  const repo = await call(token, `https://api.github.com/repos/${REPO}`);
  if (repo.permissions && !repo.permissions.push) throw new GitHubError("forbidden", "Cette clé peut lire le dépôt mais pas y écrire");
  return true;
}
