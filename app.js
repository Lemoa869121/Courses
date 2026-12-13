import { readRecipes, updateRecipes, checkToken, updateFoyer, REPO } from "./github.js";
import { mergeDoc, normDoc, sameDoc, stampPlan, stampKey, planSig, liveHistory } from "./sync.js";
import { tagsOf, matchesFilters, filterOptions, drawRecipes, SEASONS } from "./menu-logic.js";
import { extractItems, parseRecipeItems, parseRecipeText, itemsToText, cleanPastedText } from "./pdfimport.js";

/* ============ Constantes ============ */
const UNITS = ["","g","kg","ml","cl","l","pièce","c. à s.","c. à c.","pincée","gousse","tranche","botte","sachet","boîte","pot","paquet","barquette","filet","cm"];
const CATS = ["Viande","Poisson","Végé","Pâtes & riz","Soupe","Salade","Dessert","Autre"];
const AISLES = ["Fruits & légumes","Boucherie & poisson","Crèmerie & œufs","Frais (traiteur)","Boulangerie","Épicerie salée","Épicerie sucrée","Condiments & épices","Surgelés","Boissons","Hygiène & maison","Autres"];
const KW = [
 ["Fruits & légumes","tomate carotte oignon échalote ail poireau courgette aubergine poivron salade laitue épinard chou brocoli champignon pomme poire banane citron orange fraise framboise avocat concombre radis patate navet céleri fenouil haricot persil coriandre basilic menthe ciboulette thym romarin gingembre potiron butternut courge mangue ananas kiwi raisin abricot pêche cerise betterave endive asperge artichaut"],
 ["Boucherie & poisson","poulet boeuf veau porc agneau dinde canard steak viande saucisse lardon jambon bacon chorizo merguez poisson saumon cabillaud thon crevette moule colin truite sardine escalope magret"],
 ["Crèmerie & œufs","lait crème beurre oeuf fromage yaourt mozzarella parmesan emmental gruyère comté feta chèvre ricotta mascarpone camembert raclette reblochon skyr"],
 ["Boulangerie","pain baguette brioche tortilla wrap pita"],
 ["Épicerie salée","pâtes spaghetti tagliatelle penne riz semoule quinoa lentille pois farine bouillon conserve coulis chapelure maïs olive cornichon nouille boulgour couscous"],
 ["Épicerie sucrée","sucre chocolat miel confiture levure vanille cacao biscuit céréale sirop amande noisette noix compote"],
 ["Condiments & épices","sel poivre huile vinaigre moutarde mayonnaise ketchup soja paprika cumin curry curcuma cannelle muscade piment laurier origan épice"],
 ["Surgelés","surgelé glace frites"],
 ["Boissons","eau jus vin bière soda café thé"],
 ["Hygiène & maison","papier essuie éponge lessive savon shampoing dentifrice sac"],
];
const MASS={g:1,kg:1000}, VOL={ml:1,cl:10,l:1000};
const COUNTABLE=["pièce","gousse","tranche","botte","sachet","boîte","pot","paquet","barquette","filet","cm",""];
const ICON_CHECK='<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>';
const ICON_X='<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>';

/* ============ Utilitaires ============ */
const $=s=>document.querySelector(s);
const $$=s=>document.querySelectorAll(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=s=>String(s||"").toLowerCase().replace(/œ/g,"oe").normalize("NFD").replace(/[̀-ͯ]/g,"").trim();
const keyName=s=>norm(s).replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim().split(" ").map(w=>w.length>3&&/[sx]$/.test(w)?w.slice(0,-1):w).join("_");
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
function guessAisle(name){
  const n=" "+norm(name)+" ";
  if(/(^|[^a-z])huile/.test(n))return "Condiments & épices";
  if(n.includes("lait de coco"))return "Épicerie salée";
  if(n.includes("pomme de terre"))return "Fruits & légumes";
  if(/pate (feuilletee|brisee|sablee|a pizza)/.test(n))return "Boulangerie";
  if(/(sauce|coulis|concentre) (de )?tomate|tomates? (concassee|pelee)/.test(n))return "Épicerie salée";
  let best=null,len=0;
  for(const [a,words] of KW)for(const raw of words.split(" ")){
    const w=norm(raw);if(!w)continue;
    if(new RegExp("(^|[^a-z])"+w+"(s|x)?([^a-z]|$)").test(n)&&w.length>len){best=a;len=w.length}
  }
  return best||"Autres";
}
let toastT;
function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove("show"),2600)}
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}

/* ============ État ============ */
const state={
  recipes:[], recipesError:false,
  settings:{people:4},
  plan:{items:[],checked:{},have:{},extras:[]},
};

/* ============ Recettes (fichier du dépôt) ============ */
let repoRecipes=[];
function mergeRecipes(){
  const mine=Local.get("myrecipes",[]).filter(r=>r&&r.id&&r.name).map(r=>({...r,local:true}));
  state.recipes=[...repoRecipes,...mine.filter(m=>!repoRecipes.some(r=>r.id===m.id))];
}
const ghToken=()=>Local.get("ghtoken","")||"";
async function loadRecipes(){
  state.recipesError=false;state.ghError="";
  const token=ghToken();
  let done=false;
  if(token){
    try{repoRecipes=(await readRecipes(token)).recipes.filter(r=>r&&r.id&&r.name);done=true}
    catch(e){state.ghError=e.message||"Erreur GitHub"}
  }
  if(!done){
    try{
      const res=await fetch("recipes.json?v="+Date.now(),{cache:"no-store"});
      if(!res.ok)throw new Error(res.status);
      const data=await res.json();
      repoRecipes=(Array.isArray(data)?data:[]).filter(r=>r&&r.id&&r.name);
    }catch(e){state.recipesError=true}
  }
  mergeRecipes();renderAll();applyShareIfReady();
}
let lastLoad=Date.now();
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState!=="visible")return;
  if(Date.now()-lastLoad>20000){lastLoad=Date.now();loadRecipes()}
  if(Date.now()-lastSync>5000)syncNow();
});

/* ============ Stockage sur l'appareil ============ */
const Local={
  get(k,d){try{const v=localStorage.getItem("courses:"+k);return v?JSON.parse(v):d}catch(e){return d}},
  put(k,v){try{localStorage.setItem("courses:"+k,JSON.stringify(v));return true}catch(e){toast("Enregistrement impossible sur cet appareil");return false}}
};
state.settings={...state.settings,...Local.get("settings",{})};
state.plan={...state.plan,...Local.get("plan",{})};
state.history=Local.get("history",[]);
const Store={
  setSettings(s){state.settings={...state.settings,...s};Local.put("settings",state.settings);renderAll()},
  setPlan(p){state.plan=stampPlan(p);Local.put("plan",state.plan);renderAll();scheduleSync()},
  patchPlanMap(field,key,val){state.plan=stampKey(state.plan,field,key,val);Local.put("plan",state.plan);renderAll();scheduleSync()},
  setHistory(h){state.history=h;Local.put("history",h);renderAll();scheduleSync()}
};

/* ============ Partage avec le foyer (menu, liste, avancement, menus enregistrés) ============ */
// Avec une clé GitHub, tout est réuni dans foyer.json (branche « donnees ») et fusionné entre les téléphones.
const localDoc=()=>normDoc({plan:state.plan,history:state.history,progress:Local.get("progress",{}),progressTs:Local.get("progressTs",{})});
function applyDoc(doc){
  if(sameDoc(doc,localDoc()))return false;
  state.plan=doc.plan;state.history=doc.history;
  Local.put("plan",doc.plan);Local.put("history",doc.history);Local.put("progress",doc.progress);Local.put("progressTs",doc.progressTs);
  return true;
}
state.sync="";            // "", "ok", "erreur"
let syncT=null,syncing=false,syncAgain=false,lastSync=0;
function scheduleSync(delay=1200){if(!ghToken())return;clearTimeout(syncT);syncT=setTimeout(syncNow,delay)}
async function syncNow(){
  const token=ghToken();if(!token)return;
  if(syncing){syncAgain=true;return}
  syncing=true;syncAgain=false;clearTimeout(syncT);
  try{
    let merged=null;
    await updateFoyer(token,remote=>{
      merged=mergeDoc(remote||{},localDoc());
      return remote&&sameDoc(merged,remote)?remote:merged;
    },"Menu et liste du foyer");
    state.sync="ok";state.syncError="";lastSync=Date.now();
    if(merged&&applyDoc(merged))renderAll();else renderGitHub();
  }catch(e){state.sync="erreur";state.syncError=e.message||"Erreur GitHub";renderGitHub()}
  syncing=false;
  if(syncAgain)scheduleSync(300);
}
setInterval(()=>{if(document.visibilityState==="visible"&&ghToken()&&Date.now()-lastSync>30000)syncNow()},10000);

/* ============ Navigation ============ */
let tab="menu";
function setTab(t){
  tab=t;$$(".view").forEach(v=>v.classList.toggle("active",v.id==="v-"+t));
  $$("nav.tabs button").forEach(b=>b.classList.toggle("active",b.dataset.tab===t));
  window.scrollTo(0,0);
  if(typeof renderBanner==="function"&&state.recipes)renderBanner();
}
window.setTab=setTab;
$$("nav.tabs button").forEach(b=>b.onclick=()=>setTab(b.dataset.tab));

/* ============ Liste de courses ============ */
function planRecipes(){
  return (state.plan.items||[]).map(it=>({it,r:state.recipes.find(r=>r.id===it.rid)})).filter(x=>x.r);
}
// Ingrédients équivalents ramenés à un même nom (ex. « gousse d'ail » → ail, unité gousse).
function canonIng(ing){
  let name=ing.name.trim(),unit=ing.unit||"";
  const m=name.match(/^gousses?\s+d['’ ]\s*ail\b(.*)$/i);
  if(m&&(!unit||unit==="pièce")){name="ail"+m[1];unit="gousse"}
  return {name,unit};
}
const cap=s=>s?s.charAt(0).toUpperCase()+s.slice(1):s;
function buildList(){
  const map=new Map();
  for(const {it,r} of planRecipes()){
    const factor=(it.servings||state.settings.people)/(r.servings||state.settings.people||1);
    for(const ing of (r.ingredients||[])){
      if(!ing.name)continue;
      const {name,unit}=canonIng(ing);
      let qty=(ing.qty===null||ing.qty===""||ing.qty===undefined)?null:Number(ing.qty)*factor;
      let fam=unit;
      if(MASS[unit]){if(qty!==null)qty*=MASS[unit];fam="g"}else if(VOL[unit]){if(qty!==null)qty*=VOL[unit];fam="ml"}
      const key=keyName(name);
      const aisle=AISLES.includes(ing.aisle)?ing.aisle:guessAisle(name);
      const pl=ing.placard===true||(ing.placard===undefined&&aisle==="Condiments & épices");
      let e=map.get(key);
      if(!e){e={key,name:cap(name),parts:new Map(),noQty:false,aisle,placard:pl};map.set(key,e)}
      else e.placard=e.placard&&pl;
      if(qty===null||isNaN(qty))e.noQty=true;else e.parts.set(fam,(e.parts.get(fam)||0)+qty);
    }
  }
  for(const x of (state.plan.extras||[])){
    const key="extra__"+x.id;
    map.set(key,{key,name:cap(x.name),parts:new Map(),noQty:false,aisle:x.aisle||guessAisle(x.name),extra:x.id});
  }
  return [...map.values()];
}
const PLURAL={gousse:"gousses",sachet:"sachets",pincée:"pincées",tranche:"tranches",botte:"bottes",boîte:"boîtes",pot:"pots",paquet:"paquets",barquette:"barquettes",pièce:"pièces",filet:"filets"};
function fmtPart(q,u,shop){
  if(u==="g"){if(q>=1000){q=Math.round(q/10)/100;u="kg"}else q=q>=50?Math.round(q/5)*5:Math.max(1,Math.round(q))}
  else if(u==="ml"){if(q>=1000){q=Math.round(q/10)/100;u="l"}else if(q>=100){q=Math.round(q/10);u="cl"}else q=Math.max(1,Math.round(q))}
  else if(COUNTABLE.includes(u))q=shop?Math.ceil(q-0.001):Math.ceil(q*2-0.001)/2;
  else q=Math.round(q*10)/10;
  if(q>1&&PLURAL[u])u=PLURAL[u];
  const s=String(q).replace(".",",");
  return u?`${s} ${u}`:s;
}
// e : entrée de liste (parts) ou ancienne forme {qty,fam,hasQty,noQty}
function fmtQty(e){
  const parts=e.parts?[...e.parts].map(([u,q])=>fmtPart(q,u,true)):(e.hasQty?[fmtPart(e.qty,e.fam)]:[]);
  if(!parts.length)return e.noQty?"selon besoin":"";
  return parts.join(" + ")+(e.noQty?" + selon besoin":"");
}
// Quantité affichée dans la liste : celle modifiée à la main si elle existe, sinon la quantité calculée.
const qtyText=e=>{const o=(state.plan.qty||{})[e.key];return typeof o==="string"&&o.trim()?o.trim():fmtQty(e)};
const isEdited=e=>{const o=(state.plan.qty||{})[e.key];return typeof o==="string"&&!!o.trim()};
const qtyBtn=e=>`<button class="qtyR${isEdited(e)?" edited":""}" data-q="${esc(e.key)}" title="Modifier la quantité">${esc(qtyText(e))||"＋ qté"}</button>`;
const clonePlan=()=>JSON.parse(JSON.stringify(state.plan));

/* ============ Rendu ============ */
function renderBanner(){
  let h="";
  if(state.recipesError)h+=`<div class="banner">Impossible de charger les recettes.</div>`;
  const nLocal=state.recipes.filter(r=>r.local).length;
  if(nLocal&&!ghToken()&&(tab==="recipes"||tab==="menu"))h+=`<div class="banner">${nLocal} recette${nLocal>1?"s sont":" est"} seulement sur ce téléphone. Pour ${nLocal>1?"les":"la"} partager avec le foyer : <a href="#" onclick="setTab('settings');return false" style="color:inherit;font-weight:700">Réglages → GitHub</a>.</div>`;
  $("#banner").innerHTML=h;
}

/* ---- Filtres et règles de variété (mémorisés sur l'appareil) ---- */
const DEFAULT_FILTERS={quick:[],meats:[],starches:[],seasons:[],vegs:[],q:""};
const DEFAULT_VARY={on:true,soup:1,starch:2,veg:2,meat:0,quick:0};
const filters=()=>({...DEFAULT_FILTERS,...(state.settings.filters||{})});
const vary=()=>({...DEFAULT_VARY,...(state.settings.vary||{})});
// Pool du tirage : recettes filtrées ; les desserts n'y sont que si le filtre « Dessert » est choisi.
function drawPool(){
  const f=filters();
  return state.recipes.filter(r=>matchesFilters(r,f)&&(tagsOf(r).meats[0]!=="Dessert"||(f.meats||[]).includes("Dessert")));
}
const FILTER_GROUPS=[["quick","Temps"],["meats","Viande"],["starches","Féculent"],["seasons","Saison"],["vegs","Légume"]];
const progress=()=>Local.get("progress",{});
function statusOf(rid){const p=progress()[rid];if(!p)return "";if(p.done)return "done";return (p.steps||[]).length?"doing":""}
const fmtDate=iso=>{try{return new Date(iso).toLocaleDateString("fr-FR",{weekday:"long",day:"numeric",month:"long"})}catch(e){return ""}};

let drawN=null;
function renderMenu(){
  const items=planRecipes(), n=state.recipes.length;
  if(!n){$("#menu-body").innerHTML=`<div class="card empty"><h3>Aucune recette pour l'instant</h3>Ajoute tes recettes dans l'onglet Recettes.</div>`;$("#menu-sub").textContent="";return}
  const f=filters(), v=vary(), pool=drawPool(), opts=filterOptions(state.recipes);
  if(drawN===null)drawN=Math.min(5,Math.max(1,pool.length));
  drawN=Math.max(1,Math.min(drawN,Math.max(1,pool.length),14));
  const nActive=FILTER_GROUPS.reduce((s,[k])=>s+(f[k]||[]).length,0)+(f.q?1:0);
  let h=`<details class="card" id="filters-box" ${state.ui_filtersOpen?"open":""}><summary class="row" style="cursor:pointer;list-style:none"><b class="grow">Filtres${nActive?` <span class="tag" style="background:var(--accent-soft);color:var(--accent)">${nActive}</span>`:""}</b><span class="sub">${pool.length} recette${pool.length>1?"s":""} ▾</span></summary>`;
  for(const [k,label] of FILTER_GROUPS){
    const vals=opts[k];if(!vals.length)continue;
    h+=`<label class="f">${label}</label><div class="chips" style="margin:4px 0">${vals.map(val=>`<button class="chip ${(f[k]||[]).includes(val)?"on":""}" data-fk="${k}" data-fv="${esc(val)}">${esc(val)}</button>`).join("")}</div>`;
  }
  h+=`<label class="f">Recherche</label><input type="search" id="f-q" placeholder="ex. curry, chorizo, épinards…" value="${esc(f.q||"")}">
    ${nActive?`<button class="btn ghost small" id="f-reset" style="margin-top:10px">Tout effacer</button>`:""}
    <p class="sub" style="margin:10px 0 0">Viande, féculent et légumes sont déduits des ingrédients. Sans saison indiquée, une recette compte pour toute l'année. Les desserts ne sont tirés que si tu choisis « Dessert ».</p></details>`;
  const sel=(key,label,max,zero)=>`<label class="row" style="justify-content:space-between;margin-top:8px;font-size:14px"><span>${label}</span><select data-vk="${key}" style="width:auto;padding:6px 8px">${Array.from({length:max+1},(_,i)=>`<option value="${i}" ${+v[key]===i?"selected":""}>${i===0?zero:i}</option>`).join("")}</select></label>`;
  h+=`<details class="card" style="margin-top:10px" ${state.ui_varyOpen?"open":""} id="vary-box"><summary class="row" style="cursor:pointer;list-style:none"><label class="row grow" style="gap:8px" onclick="event.stopPropagation()"><input type="checkbox" id="vary-on" ${v.on?"checked":""} style="width:20px;height:20px;accent-color:var(--accent)"><b>Varier les repas</b></label><span class="btn ghost small" style="pointer-events:none">Régler ▾</span></summary>
    ${sel("soup","Soupes : au plus",3,"sans limite")}${sel("starch","Même féculent : au plus",3,"sans limite")}${sel("veg","Même légume : au plus",3,"sans limite")}${sel("meat","Même viande : au plus",3,"sans limite")}${sel("quick","Recettes rapides (≤ 35 min) : au moins",7,"pas d'exigence")}
    <p class="sub" style="margin:8px 0 0">Tomate et carotte ne comptent pas dans « même légume » : elles sont trop fréquentes.</p></details>`;
  h+=`<div class="card menu-pick" style="margin-top:10px">
    <div class="sub">Nombre de recettes à tirer</div>
    <div class="stepper big"><button id="dn-minus">−</button><span>${drawN}</span><button id="dn-plus">+</button></div>
    <button class="btn block" id="draw" ${pool.length?"":"disabled"}><svg viewBox="0 0 24 24"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>${items.length?"Nouveau tirage":"Tirer au hasard"}</button>
    <div class="sub">${pool.length?`parmi ${pool.length} recette${pool.length>1?"s":""}${pool.length<n?" filtrée"+(pool.length>1?"s":""):""}`:"Aucune recette ne correspond aux filtres"}</div></div>`;
  if(items.length){
    h+=`<div class="row" style="margin:22px 2px 4px"><h2 class="grow">Menu</h2>${savedEntry()?`<button class="btn ghost small" id="save-plan" disabled>✓ Enregistré</button>`:`<button class="btn ghost small" id="save-plan">💾 Enregistrer</button>`}<button class="btn ghost small" id="share-plan">🔗 Partager</button></div>
      <div class="sub" style="margin:0 2px 10px">${state.plan.date?`${state.plan.shared?"Tirage partagé":"Tirage"} du ${esc(fmtDate(state.plan.date))}`:""}</div><div class="stack">`;
    items.forEach(({it,r},i)=>{
      const st=statusOf(r.id), t=tagsOf(r);
      h+=`<div class="card"><div class="meal"><div class="num" ${st==="done"?'style="background:var(--green-soft);color:var(--green)"':""}>${st==="done"?"✓":i+1}</div><div class="grow" data-view="${esc(r.id)}" style="cursor:pointer"><h3>${esc(r.name)}</h3><div class="sub">${st==="done"?`<span class="tag">Réalisée</span> `:st==="doing"?`<span class="tag" style="background:var(--accent-soft);color:var(--accent)">En cours</span> `:""}${esc([t.meats[0],t.starches[0]].filter(Boolean).join(" · "))}${r.prepTime?` · ${esc(r.prepTime)} min`:""}</div></div></div>
      <div class="meal-actions">
        <div class="stepper"><button data-sv="${i}" data-d="-1">−</button><span>${it.servings||state.settings.people} pers.</span><button data-sv="${i}" data-d="1">+</button></div>
        <span class="grow"></span>
        <button class="icon-btn" title="Changer" data-swap="${i}"><svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg></button>
        <button class="icon-btn" title="Retirer" data-rm="${i}">${ICON_X}</button>
      </div></div>`;
    });
    h+=`<div class="row" style="gap:8px"><button class="btn soft grow" id="plus-one">＋1 recette au hasard</button><button class="btn ghost grow" id="add-to-menu">Choisir…</button></div>
      </div><button class="btn block" style="margin-top:16px" onclick="setTab('list')">Voir la liste de courses →</button>`;
  }
  const nh=liveHistory(state.history).length;
  if(nh)h+=`<button class="btn soft block" style="margin-top:12px" id="open-history">📅 Menus enregistrés (${nh})</button>`;
  $("#menu-body").innerHTML=h;
  $("#menu-sub").textContent=items.length?`${items.length} recette${items.length>1?"s":""} au menu`:"Tire tes repas, ajuste les quantités, récupère ta liste.";
  // filtres
  $("#filters-box").ontoggle=e=>{state.ui_filtersOpen=e.target.open};
  $("#vary-box").ontoggle=e=>{state.ui_varyOpen=e.target.open};
  $$("[data-fk]").forEach(b=>b.onclick=()=>{const nf=filters();const k=b.dataset.fk,val=b.dataset.fv;nf[k]=(nf[k]||[]).includes(val)?nf[k].filter(x=>x!==val):[...(nf[k]||[]),val];Store.setSettings({filters:nf})});
  let qT;$("#f-q").oninput=e=>{clearTimeout(qT);const val=e.target.value;qT=setTimeout(()=>{Store.setSettings({filters:{...filters(),q:val}});const q=$("#f-q");if(q){q.focus();q.setSelectionRange(val.length,val.length)}},350)};
  const fr=$("#f-reset");if(fr)fr.onclick=()=>Store.setSettings({filters:{...DEFAULT_FILTERS}});
  $("#vary-on").onchange=e=>Store.setSettings({vary:{...vary(),on:e.target.checked}});
  $$("[data-vk]").forEach(s=>s.onchange=()=>Store.setSettings({vary:{...vary(),[s.dataset.vk]:+s.value}}));
  // tirage
  $("#dn-minus").onclick=()=>{drawN=Math.max(1,drawN-1);renderMenu()};
  $("#dn-plus").onclick=()=>{drawN=Math.min(Math.max(1,pool.length),14,drawN+1);renderMenu()};
  $("#draw").onclick=doDraw;
  const add=$("#add-to-menu");if(add)add.onclick=openPicker;
  const po=$("#plus-one");if(po)po.onclick=plusOne;
  const sp=$("#share-plan");if(sp)sp.onclick=sharePlan;
  const svp=$("#save-plan");if(svp)svp.onclick=savePlan;
  const oh=$("#open-history");if(oh)oh.onclick=openHistory;
  $$("[data-sv]").forEach(b=>b.onclick=()=>{const p=clonePlan();const it=p.items[+b.dataset.sv];it.servings=Math.max(1,(it.servings||state.settings.people)+(+b.dataset.d));Store.setPlan(p)});
  $$("[data-swap]").forEach(b=>b.onclick=()=>swapOne(+b.dataset.swap));
  $$("[data-rm]").forEach(b=>b.onclick=()=>{const p=clonePlan();p.items.splice(+b.dataset.rm,1);Store.setPlan(p)});
  $$("[data-view]").forEach(b=>b.onclick=()=>openRecipe(b.dataset.view));
}
let confirmDraw=false,confirmClear=false;
function doDraw(){
  if(state.plan.items.length&&!confirmDraw){confirmDraw=true;toast("Touche encore pour remplacer le menu actuel");setTimeout(()=>confirmDraw=false,3000);return}
  confirmDraw=false;
  const {picks,relaxed}=drawRecipes(drawPool(),drawN,vary());
  Store.setPlan({items:picks.map(r=>({rid:r.id,servings:state.settings.people})),checked:{},have:{},extras:state.plan.extras||[],date:new Date().toISOString()});
  toast(relaxed&&vary().on?"Pas assez de recettes pour tout varier : règles assouplies":"Menu tiré au hasard !");
}
function swapOne(i){
  const p=clonePlan();const cur=planRecipes().map(x=>x.r);
  const others=cur.filter((_,k)=>k!==i);
  const pool=drawPool().filter(r=>!cur.some(c=>c.id===r.id));
  if(!pool.length){toast("Pas d'autre recette disponible avec ces filtres");return}
  const {picks}=drawRecipes(pool,others.length+1,vary(),others);
  p.items[i].rid=picks[picks.length-1].id;Store.setPlan(p);
}
function plusOne(){
  const cur=planRecipes().map(x=>x.r);
  const pool=drawPool().filter(r=>!cur.some(c=>c.id===r.id));
  if(!pool.length){toast("Plus aucune recette disponible avec ces filtres");return}
  const {picks,relaxed}=drawRecipes(pool,cur.length+1,vary(),cur);
  const p=clonePlan();p.items.push({rid:picks[picks.length-1].id,servings:state.settings.people});Store.setPlan(p);
  if(relaxed&&vary().on)toast("Règles de variété assouplies pour cette recette");
}

/* ---- Menus enregistrés (partagés avec le foyer) ---- */
const savedEntry=()=>{const sig=planSig(state.plan.items);return sig&&liveHistory(state.history).find(h=>planSig(h.items)===sig)};
function savePlan(){
  const items=planRecipes();if(!items.length)return;
  const now=new Date().toISOString();
  const entry={id:uid(),date:state.plan.date||now,savedAt:now,at:Date.now(),items:items.map(({it})=>({rid:it.rid,servings:it.servings||state.settings.people})),names:items.map(({r})=>r.name)};
  Store.setHistory([entry,...state.history]);
  toast(ghToken()?"Menu enregistré pour le foyer":"Menu enregistré sur ce téléphone");
}
function openHistory(){
  const list=liveHistory(state.history);
  if(!list.length){closeSheet();return}
  openSheet(`<div class="row"><h2 class="grow">Menus enregistrés</h2><button class="icon-btn" id="hi-close">${ICON_X}</button></div>
    <p class="sub">${ghToken()?"Partagés avec tout le foyer.":"Sur ce téléphone seulement (ajoute la clé GitHub dans Réglages pour les partager)."}</p>
    <div class="stack" style="margin-top:10px">${list.map(h=>`<div class="card" style="padding:12px 14px">
      <b>${esc(cap(fmtDate(h.date)))}</b> <span class="sub">· ${h.items.length} recette${h.items.length>1?"s":""}</span>
      <div class="sub" style="margin-top:4px">${h.items.map((it,k)=>esc((state.recipes.find(r=>r.id===it.rid)||{}).name||(h.names||[])[k]||"Recette supprimée")).join(" · ")}</div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn small grow" data-hi-use="${esc(h.id)}">Reprendre ce menu</button><button class="btn ghost small" data-hi-del="${esc(h.id)}">Effacer</button></div>
    </div>`).join("")}</div>`);
  $("#hi-close").onclick=closeSheet;
  $$("[data-hi-use]").forEach(b=>b.onclick=()=>{
    const h=state.history.find(x=>x.id===b.dataset.hiUse);if(!h)return;
    if(state.plan.items.length&&b.dataset.sure!=="1"){b.dataset.sure="1";b.textContent="Remplacer le menu actuel ?";return}
    const known=h.items.filter(it=>state.recipes.some(r=>r.id===it.rid));
    Store.setPlan({items:known.map(it=>({...it})),checked:{},have:{},extras:[],qty:{},date:new Date().toISOString()});
    closeSheet();setTab("menu");toast("Menu repris");
  });
  $$("[data-hi-del]").forEach(b=>b.onclick=()=>{
    if(b.dataset.sure!=="1"){b.dataset.sure="1";b.textContent="Sûr ?";return}
    Store.setHistory(state.history.map(x=>x.id===b.dataset.hiDel?{id:x.id,date:x.date,deleted:true,at:Date.now()}:x));
    openHistory();
  });
}

/* ---- Partage du tirage par lien ---- */
const b64url=s=>btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64url=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0)));
async function sharePlan(){
  const data={d:state.plan.date||new Date().toISOString(),i:state.plan.items.map(it=>[it.rid,it.servings||state.settings.people])};
  const url=location.origin+location.pathname+"#tirage="+b64url(JSON.stringify(data));
  const names=planRecipes().map(x=>"• "+x.r.name).join("\n");
  const text=`Menu du ${fmtDate(data.d)} :\n${names}`;
  try{
    if(navigator.share){await navigator.share({title:"Menu de la semaine",text,url});return}
    await navigator.clipboard.writeText(text+"\n"+url);toast("Lien copié");
  }catch(e){if(e&&e.name==="AbortError")return;openSheet(`<h2>Lien du tirage</h2><textarea style="min-height:120px">${esc(url)}</textarea>`)}
}
let pendingShare=null;
function readShareHash(){
  const m=location.hash.match(/^#tirage=([A-Za-z0-9_-]+)/);if(!m)return;
  try{pendingShare=JSON.parse(unb64url(m[1]))}catch(e){toast("Lien de tirage illisible")}
  history.replaceState(null,"",location.pathname+location.search);
}
function applyShareIfReady(){
  if(!pendingShare||!state.recipes.length)return;
  const sh=pendingShare;pendingShare=null;
  const items=(sh.i||[]).map(([rid,sv])=>({rid,servings:+sv||state.settings.people}));
  const known=items.filter(it=>state.recipes.some(r=>r.id===it.rid));
  const missing=items.length-known.length;
  const doApply=()=>{Store.setPlan({items:known,checked:{},have:{},extras:[],date:sh.d||new Date().toISOString(),shared:true});setTab("menu");closeSheet();toast("Tirage partagé reçu")};
  if(!state.plan.items.length){doApply();if(missing)toast(`${missing} recette(s) pas encore disponible(s) ici`);return}
  openSheet(`<h2>Tirage partagé</h2><p class="sub">Menu du ${esc(fmtDate(sh.d))} : ${known.length} recette${known.length>1?"s":""}${missing?` (${missing} pas encore disponible${missing>1?"s":""} sur ce téléphone)`:""}.<br>Il remplacera ton menu actuel et ta liste.</p>
    <div class="stack" style="margin-top:10px">${known.map(it=>`<div class="card" style="padding:10px 14px">${esc(state.recipes.find(r=>r.id===it.rid).name)} <span class="sub">· ${it.servings} pers.</span></div>`).join("")}</div>
    <div class="row" style="gap:8px;margin-top:14px"><button class="btn ghost grow" id="sh-no">Garder le mien</button><button class="btn grow" id="sh-yes">Remplacer</button></div>`);
  $("#sh-no").onclick=closeSheet;$("#sh-yes").onclick=doApply;
}
window.addEventListener("hashchange",()=>{readShareHash();applyShareIfReady()});

/* ---- Recherche par ingrédients (frigo, mémorisé sur l'appareil) ---- */
let fridge=[];
try{fridge=JSON.parse(localStorage.getItem("courses:fridge")||"[]")}catch(e){fridge=[]}
const saveFridge=()=>{try{localStorage.setItem("courses:fridge",JSON.stringify(fridge))}catch(e){}};
const words=s=>norm(s).replace(/[^a-z0-9 ]/g," ").split(/\s+/).filter(w=>w.length>1&&!["de","du","la","le","les","des","en","au","aux","a"].includes(w)).map(w=>w.length>3&&/[sx]$/.test(w)?w.slice(0,-1):w);
function ingMatches(ingName,item){
  const a=words(ingName),b=words(item);
  return b.length>0&&b.every(w=>a.some(x=>x===w||(w.length>=4&&x.startsWith(w))));
}
function fridgeScore(r){
  const needed=(r.ingredients||[]).filter(i=>i.name&&i.aisle!=="Condiments & épices"&&!i.placard);
  const have=needed.filter(i=>fridge.some(f=>ingMatches(i.name,f)));
  return {have,needed,missing:needed.filter(i=>!have.includes(i))};
}
$("#fridge-form").onsubmit=e=>{
  e.preventDefault();
  const items=$("#fridge-in").value.split(/[,;]/).map(s=>s.trim()).filter(Boolean);
  for(const it of items)if(!fridge.some(f=>norm(f)===norm(it)))fridge.push(it);
  $("#fridge-in").value="";saveFridge();renderRecipes();
};

let recFilter="",recCat="";
function renderRecipes(){
  const n=state.recipes.length;
  $("#rec-count").textContent=n?`${n} recette${n>1?"s":""}`:"";
  $("#fridge-chips").innerHTML=fridge.map((f,i)=>`<button class="chip on" data-fr="${i}">${esc(f)} ✕</button>`).join("")+(fridge.length>1?`<button class="chip" id="fr-clear">Tout effacer</button>`:"");
  $$("[data-fr]").forEach(b=>b.onclick=()=>{fridge.splice(+b.dataset.fr,1);saveFridge();renderRecipes()});
  const fc=$("#fr-clear");if(fc)fc.onclick=()=>{fridge=[];saveFridge();renderRecipes()};
  if(fridge.length){
    const ranked=state.recipes.map(r=>({r,s:fridgeScore(r)})).filter(x=>x.s.have.length)
      .sort((a,b)=>(b.s.have.length/b.s.needed.length)-(a.s.have.length/a.s.needed.length)||b.s.have.length-a.s.have.length);
    $("#rec-list").innerHTML=ranked.length?ranked.map(({r,s})=>`<div class="card rec" data-open="${esc(r.id)}"><div class="grow"><h3>${esc(r.name)}</h3>
      <div class="meta"><b style="color:var(--green)">${s.have.length}/${s.needed.length} ingrédients</b>${s.missing.length?` · manque : ${esc(s.missing.slice(0,5).map(i=>i.name).join(", "))}${s.missing.length>5?"…":""}`:" · tu as tout !"}</div></div>
      <svg viewBox="0 0 24 24" style="color:var(--muted)"><path d="m9 18 6-6-6-6"/></svg></div>`).join("")
      :`<div class="empty">Aucune recette n'utilise ces ingrédients</div>`;
    $$("[data-open]").forEach(c=>c.onclick=()=>openRecipe(c.dataset.open));
    $("#rec-cats").innerHTML="";
    return;
  }
  const cats=[...new Set(state.recipes.map(r=>r.category).filter(Boolean))].sort();
  $("#rec-cats").innerHTML=cats.length>1?cats.map(c=>`<button class="chip ${recCat===c?"on":""}" data-cat="${esc(c)}">${esc(c)}</button>`).join(""):"";
  $$("[data-cat]").forEach(b=>b.onclick=()=>{recCat=recCat===b.dataset.cat?"":b.dataset.cat;renderRecipes()});
  const q=norm(recFilter);
  const list=state.recipes.filter(r=>(!recCat||r.category===recCat)&&(!q||norm(r.name).includes(q)||(r.ingredients||[]).some(i=>norm(i.name).includes(q)))).sort((a,b)=>a.name.localeCompare(b.name,"fr"));
  if(!n){$("#rec-list").innerHTML=`<div class="empty"><h3>Ton carnet est vide</h3></div>`;return}
  if(!list.length){$("#rec-list").innerHTML=`<div class="empty">Aucun résultat</div>`;return}
  const inPlan=new Set(state.plan.items.map(i=>i.rid));
  $("#rec-list").innerHTML=list.map(r=>`<div class="card rec" data-open="${esc(r.id)}"><div class="grow"><h3>${esc(r.name)}</h3><div class="meta">${r.category?`<span class="tag">${esc(r.category)}</span> · `:""}${r.servings||"?"} pers. · ${(r.ingredients||[]).length} ingrédients${inPlan.has(r.id)?" · <b style='color:var(--accent)'>au menu</b>":""}${r.local?" · <b style='color:var(--accent)'>sur ce téléphone seulement</b>":""}</div></div><svg viewBox="0 0 24 24" style="color:var(--muted)"><path d="m9 18 6-6-6-6"/></svg></div>`).join("");
  $$("[data-open]").forEach(c=>c.onclick=()=>openRecipe(c.dataset.open));
}
$("#rec-search").oninput=e=>{recFilter=e.target.value;renderRecipes()};

function renderList(){
  const all=buildList(), items=planRecipes();
  const checked=state.plan.checked||{},have=state.plan.have||{};
  const showPl=!!state.settings.showPlacard;
  const isPl=e=>!showPl&&!e.extra&&e.placard;
  const placard=all.filter(e=>isPl(e)&&!have[e.key]);
  const toBuy=all.filter(e=>!have[e.key]&&!isPl(e)),atHome=all.filter(e=>have[e.key]);
  const done=toBuy.filter(e=>checked[e.key]).length,left=toBuy.length-done;
  const badge=$("#list-badge");badge.textContent=left;badge.classList.toggle("hidden",!left);
  $("#list-sub").textContent=all.length?`${done}/${toBuy.length} dans le panier · ${items.length} recette${items.length>1?"s":""}`:"";
  if(!all.length){
    $("#list-body").innerHTML=`<div class="empty"><h3>Liste vide</h3>Tire un menu au sort pour générer ta liste.<div style="margin-top:14px"><button class="btn" onclick="setTab('menu')">Aller au menu</button></div></div>${extraForm()}`;
    bindExtra();return;
  }
  let h=`<div class="progress"><i style="width:${toBuy.length?done/toBuy.length*100:0}%"></i></div>
    <div class="row no-print" style="gap:6px;margin-top:12px;flex-wrap:wrap">
      <button class="btn ghost small" id="keep-list">📝 Envoyer vers Keep</button>
      <button class="btn ghost small" id="print-list">🖨️ Imprimer</button>
      <label class="row" style="gap:6px;font-size:14px;margin-left:auto"><input type="checkbox" id="show-pl" ${showPl?"checked":""} style="width:18px;height:18px;accent-color:var(--accent)">Inclure le placard</label>
    </div>`;
  for(const a of AISLES){
    const g=toBuy.filter(e=>e.aisle===a).sort((x,y)=>(checked[x.key]?1:0)-(checked[y.key]?1:0)||x.name.localeCompare(y.name,"fr"));
    if(!g.length)continue;
    h+=`<div class="aisle"><h3>${esc(a)} <span class="count">${g.length}</span></h3><div class="card items" style="padding:0">`;
    for(const e of g)h+=`<div class="item ${checked[e.key]?"done":""}">
        <button class="chk" data-chk="${esc(e.key)}" aria-label="Cocher">${checked[e.key]?ICON_CHECK:""}</button>
        <div class="grow row" data-chk="${esc(e.key)}" style="cursor:pointer;gap:8px"><div class="name grow">${esc(e.name)}</div>${qtyBtn(e)}</div>
        ${e.extra?`<button class="have" data-delx="${esc(e.extra)}">Suppr.</button>`:`<button class="have" data-have="${esc(e.key)}">J'ai</button>`}
      </div>`;
    h+=`</div></div>`;
  }
  if(placard.length){
    h+=`<div class="aisle"><h3>Placard (à vérifier) <span class="count">${placard.length}</span></h3><div class="card items" style="padding:0;opacity:.85">`;
    for(const e of placard)h+=`<div class="item"><div class="grow row" style="gap:8px"><div class="name grow">${esc(e.name)}</div>${qtyBtn(e)}</div><button class="have" data-have="${esc(e.key)}">J'ai</button></div>`;
    h+=`</div><p class="sub" style="margin:6px 2px 0">Sel, huile, épices… : vérifie qu'il en reste. Coche « Inclure le placard » pour les mettre dans la liste.</p></div>`;
  }
  h+=extraForm();
  if(atHome.length){
    h+=`<div class="aisle"><h3>Déjà à la maison <span class="count">${atHome.length}</span></h3><div class="card items" style="padding:0">`;
    for(const e of atHome)h+=`<div class="item done"><div class="grow row" style="gap:8px"><div class="name grow">${esc(e.name)}</div>${qtyBtn(e)}</div><button class="have" data-unhave="${esc(e.key)}">Remettre</button></div>`;
    h+=`</div></div>`;
  }
  h+=`<div class="row" style="margin-top:18px;gap:8px"><button class="btn ghost small grow" id="uncheck">Tout décocher</button><button class="btn ghost small grow" id="clear-plan">Vider le menu</button></div>`;
  $("#list-body").innerHTML=h;
  $$("[data-chk]").forEach(b=>b.onclick=()=>{const k=b.dataset.chk;Store.patchPlanMap("checked",k,!checked[k])});
  $$("[data-have]").forEach(b=>b.onclick=()=>{Store.patchPlanMap("have",b.dataset.have,true);toast("Rangé dans « Déjà à la maison »")});
  $$("[data-unhave]").forEach(b=>b.onclick=()=>Store.patchPlanMap("have",b.dataset.unhave,false));
  $$("[data-delx]").forEach(b=>b.onclick=()=>{const p=clonePlan();p.extras=(p.extras||[]).filter(x=>x.id!==b.dataset.delx);Store.setPlan(p)});
  $$("[data-q]").forEach(b=>b.onclick=ev=>{ev.stopPropagation();editQty(b.dataset.q)});
  $("#show-pl").onchange=e=>Store.setSettings({showPlacard:e.target.checked});
  $("#print-list").onclick=()=>window.print();
  $("#keep-list").onclick=keepList;
  $("#uncheck").onclick=()=>{const p=clonePlan();p.checked={};Store.setPlan(p)};
  $("#clear-plan").onclick=()=>{
    if(!confirmClear){confirmClear=true;toast("Touche encore pour vider le menu et la liste");setTimeout(()=>confirmClear=false,3000);return}
    confirmClear=false;Store.setPlan({items:[],checked:{},have:{},extras:[]});
  };
  bindExtra();
}
function editQty(key){
  const e=buildList().find(x=>x.key===key);if(!e)return;
  const calc=fmtQty(e),cur=isEdited(e)?qtyText(e):calc;
  openSheet(`<div class="row"><h2 class="grow">${esc(e.name)}</h2><button class="icon-btn" id="q-close">${ICON_X}</button></div>
    <label class="f">Quantité à acheter</label>
    <form id="q-form" class="row" style="gap:8px"><input type="text" id="q-val" class="grow" value="${esc(cur)}" placeholder="ex. 500 g, 2 paquets, 1 botte" autocomplete="off"><button class="btn">OK</button></form>
    ${calc?`<p class="sub" style="margin-top:10px">Quantité calculée d'après les recettes : <b>${esc(calc)}</b></p>`:""}
    ${isEdited(e)?`<button class="btn ghost block" id="q-reset" style="margin-top:6px">Revenir à la quantité calculée</button>`:""}`);
  const inp=$("#q-val");setTimeout(()=>{inp.focus();inp.select()},300);
  $("#q-close").onclick=closeSheet;
  $("#q-form").onsubmit=ev=>{ev.preventDefault();const v=inp.value.trim();
    Store.patchPlanMap("qty",key,v&&v!==calc?v:"");closeSheet();};
  const r=$("#q-reset");if(r)r.onclick=()=>{Store.patchPlanMap("qty",key,"");closeSheet()};
}
function extraForm(){return `<div class="aisle"><h3>Ajouter un article</h3><form class="row" id="extra-form"><input type="text" id="extra-name" placeholder="Ex. : papier toilette" class="grow"><button class="btn small">Ajouter</button></form></div>`}
function bindExtra(){
  const f=$("#extra-form");if(!f)return;
  f.onsubmit=e=>{e.preventDefault();const v=$("#extra-name").value.trim();if(!v)return;
    const p=clonePlan();p.extras=[...(p.extras||[]),{id:uid(),name:v,aisle:guessAisle(v)}];Store.setPlan(p)};
}
function listForExport(){
  const have=state.plan.have||{},showPl=!!state.settings.showPlacard;
  return buildList().filter(e=>!have[e.key]&&(showPl||e.extra||!e.placard));
}
$("#copy-list").onclick=async()=>{
  const all=listForExport();
  if(!all.length){toast("La liste est vide");return}
  let txt="Liste de courses\n";
  for(const a of AISLES){const g=all.filter(e=>e.aisle===a);if(!g.length)continue;txt+=`\n${a}\n`+g.map(e=>`- ${e.name}${qtyText(e)?" : "+qtyText(e):""}`).join("\n")+"\n"}
  try{await navigator.clipboard.writeText(txt);toast("Liste copiée")}
  catch(e){openSheet(`<h2>Liste</h2><textarea style="min-height:300px">${esc(txt)}</textarea>`)}
};
// Google Keep : un article par ligne (sans les articles déjà cochés), via le menu de partage du téléphone.
async function keepList(){
  const checked=state.plan.checked||{};
  const all=listForExport().filter(e=>!checked[e.key]);
  if(!all.length){toast("Tout est déjà coché");return}
  const txt=AISLES.flatMap(a=>all.filter(e=>e.aisle===a)).map(e=>`${e.name}${qtyText(e)?" : "+qtyText(e):""}`).join("\n");
  try{
    if(navigator.share){await navigator.share({title:"Courses",text:txt});return}
    await navigator.clipboard.writeText(txt);toast("Liste copiée : colle-la dans une note Keep");
  }catch(e){if(e&&e.name==="AbortError")return;openSheet(`<h2>Liste pour Keep</h2><textarea style="min-height:300px">${esc(txt)}</textarea>`)}
}

function renderSettings(){
  $("#ppl").textContent=state.settings.people;
}
$$("[data-ppl]").forEach(b=>b.onclick=()=>Store.setSettings({people:Math.max(1,Math.min(20,state.settings.people+(+b.dataset.ppl)))}));

function renderAll(){
  renderGitHub();
  renderBanner();renderMenu();renderRecipes();renderList();renderSettings();
}

/* ============ Feuilles ============ */
function openSheet(html){$("#sheet-body").innerHTML=html;$("#sheet-bg").style.display="block";requestAnimationFrame(()=>$("#sheet").classList.add("open"))}
function closeSheet(){$("#sheet").classList.remove("open");setTimeout(()=>{$("#sheet-bg").style.display="none";$("#sheet-body").innerHTML=""},250)}
$("#sheet-bg").onclick=closeSheet;

function fmtOne(i,factor){
  if(i.qty===null||i.qty===undefined||i.qty==="")return "";
  const unit=i.unit||"";let q=Number(i.qty)*factor,fam=unit;
  if(MASS[unit]){q*=MASS[unit];fam="g"}else if(VOL[unit]){q*=VOL[unit];fam="ml"}
  return fmtQty({qty:q,fam,hasQty:true,noQty:false});
}
function saveProgress(rid,p){const all=progress();if(p)all[rid]=p;else delete all[rid];Local.put("progress",all);
  const ts=Local.get("progressTs",{});ts[rid]=Date.now();Local.put("progressTs",ts);scheduleSync()}
function openRecipe(id){
  const r=state.recipes.find(x=>x.id===id);if(!r)return;
  const planIdx=state.plan.items.findIndex(i=>i.rid===id);
  const inPlan=planIdx>=0;
  let serv=inPlan?(state.plan.items[planIdx].servings||state.settings.people):state.settings.people;
  const steps=r.steps||[];
  openSheet(`<div class="row"><h2 class="grow">${esc(r.name)}</h2><button class="icon-btn" id="sh-close">${ICON_X}</button></div>
  <div class="sub">${esc([...new Set([r.category,tagsOf(r).meats[0],...tagsOf(r).starches])].filter(Boolean).join(" · "))}${r.prepTime?` · ${esc(r.prepTime)} min`:""} · fiche pour ${r.servings||"?"} pers.</div>
  <div class="row" style="margin-top:14px"><h3 class="grow">Ingrédients</h3><span class="sub">Pour</span><div class="stepper"><button id="sv-m">−</button><span id="sv-v"></span><button id="sv-p">+</button></div></div>
  <div class="card" style="margin-top:6px;padding:6px 14px" id="sh-ings"></div>
  ${steps.length?`<div class="row" style="margin-top:16px"><h3 class="grow">Étapes</h3><span class="sub" id="st-prog"></span></div><div class="card items" style="padding:0;margin-top:6px" id="sh-steps"></div>
  <div class="row" style="gap:8px;margin-top:8px"><button class="btn ghost small grow" id="st-reset">Décocher les étapes</button><button class="btn soft small grow" id="st-done"></button></div>`:""}
  ${r.notes?`<div class="notes">${esc(r.notes)}</div>`:""}
  <button class="btn block" id="sh-plan" style="margin-top:18px" ${inPlan?"disabled":""}>${inPlan?"Déjà au menu":"Ajouter au menu"}</button>
  ${r.local||ghToken()?`${r.local?`<p class="sub" style="text-align:center;margin-top:10px">Sur ce téléphone seulement${ghToken()?" : touche Modifier puis Enregistrer pour l'envoyer au foyer":" : ajoute ta clé GitHub dans Réglages pour la partager"}.</p>`:""}<div class="row" style="margin-top:8px;gap:8px"><button class="btn ghost grow" id="sh-edit">Modifier</button><button class="btn ghost grow" id="sh-del" style="color:var(--accent)">Supprimer</button></div>`:`<p class="sub" style="text-align:center;margin-top:10px">Pour modifier les recettes du foyer, ajoute ta clé GitHub dans Réglages.</p>`}`);
  const drawIngs=()=>{
    const factor=serv/(r.servings||serv);
    $("#sv-v").textContent=serv+" pers.";
    $("#sh-ings").innerHTML=(r.ingredients||[]).map(i=>`<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="grow">${esc(i.name)}</span><span class="sub">${esc(fmtOne(i,factor))}</span></div>`).join("");
  };
  const setServ=d=>{serv=Math.max(1,serv+d);drawIngs();
    if(inPlan){const p=clonePlan();const k=p.items.findIndex(i=>i.rid===id);if(k>=0){p.items[k].servings=serv;Store.setPlan(p)}}};
  $("#sv-m").onclick=()=>setServ(-1);$("#sv-p").onclick=()=>setServ(1);drawIngs();
  const drawSteps=()=>{
    if(!steps.length)return;
    const p=progress()[id]||{steps:[],done:false};const doneSet=new Set(p.steps||[]);
    $("#st-prog").textContent=p.done?"Réalisée ✓":doneSet.size?`En cours · ${doneSet.size}/${steps.length}`:`${steps.length} étapes`;
    $("#sh-steps").innerHTML=steps.map((s,k)=>`<div class="item ${doneSet.has(k)?"done":""}" data-st="${k}" style="cursor:pointer;align-items:flex-start"><button class="chk" style="margin-top:2px">${doneSet.has(k)?ICON_CHECK:""}</button><div class="grow"><b style="color:var(--accent)">${k+1}.</b> <span class="name" style="font-weight:400">${esc(s)}</span></div></div>`).join("");
    $("#st-done").textContent=p.done?"Marquer non réalisée":"✓ Recette réalisée";
    $$("[data-st]").forEach(el=>el.onclick=()=>{
      const k=+el.dataset.st;const cur=progress()[id]||{steps:[],done:false};const set=new Set(cur.steps||[]);
      set.has(k)?set.delete(k):set.add(k);
      saveProgress(id,{steps:[...set],done:set.size===steps.length});drawSteps();renderMenu();
    });
  };
  if(steps.length){
    $("#st-reset").onclick=()=>{saveProgress(id,null);drawSteps();renderMenu()};
    $("#st-done").onclick=()=>{const cur=progress()[id];if(cur&&cur.done)saveProgress(id,null);else saveProgress(id,{steps:steps.map((_,k)=>k),done:true});drawSteps();renderMenu()};
    drawSteps();
  }
  $("#sh-close").onclick=closeSheet;
  if($("#sh-edit")){
    $("#sh-edit").onclick=()=>openEditor(JSON.parse(JSON.stringify(r)));
    let armed=false;
    $("#sh-del").onclick=async()=>{
      if(!armed){armed=true;$("#sh-del").textContent="Confirmer la suppression";return}
      const btn=$("#sh-del");
      if(!r.local){
        btn.disabled=true;btn.textContent="Suppression…";
        try{repoRecipes=await updateRecipes(ghToken(),list=>list.filter(x=>x.id!==id),`Suppression de la recette « ${r.name} »`)}
        catch(e){btn.disabled=false;btn.textContent="Supprimer";toast(e.message||"Erreur GitHub");return}
      }
      Local.put("myrecipes",Local.get("myrecipes",[]).filter(x=>x.id!==id));mergeRecipes();
      const p=clonePlan();p.items=p.items.filter(i=>i.rid!==id);Store.setPlan(p);closeSheet();toast("Recette supprimée");
    };
  }
  $("#sh-plan").onclick=()=>{const p=clonePlan();p.items.push({rid:id,servings:state.settings.people});Store.setPlan(p);closeSheet();toast("Ajoutée au menu")};
}
function openPicker(){
  const used=new Set(state.plan.items.map(i=>i.rid));
  const pool=state.recipes.filter(r=>!used.has(r.id)).sort((a,b)=>a.name.localeCompare(b.name,"fr"));
  openSheet(`<h2>Ajouter au menu</h2><div class="stack" style="margin-top:12px">${pool.map(r=>`<div class="card rec" data-pick="${esc(r.id)}"><div class="grow"><h3>${esc(r.name)}</h3></div><span style="color:var(--accent);font-weight:700">+</span></div>`).join("")||"<div class='empty'>Toutes tes recettes sont déjà au menu</div>"}</div>`);
  $$("[data-pick]").forEach(c=>c.onclick=()=>{const p=clonePlan();p.items.push({rid:c.dataset.pick,servings:state.settings.people});Store.setPlan(p);closeSheet()});
}


/* ============ Ajout de recettes sur l'appareil ============ */
let edit=null;
const blankIng=()=>({name:"",qty:null,unit:"",aisle:""});
function openEditor(r){
  edit=r||{id:"local-"+uid(),name:"",servings:state.settings.people,category:"",prepTime:"",ingredients:[blankIng()],steps:[],notes:""};
  if(!edit.ingredients||!edit.ingredients.length)edit.ingredients=[blankIng()];
  const isNew=!state.recipes.some(x=>x.id===edit.id);
  openSheet(`<div class="row"><h2 class="grow">${isNew?"Nouvelle recette":"Modifier la recette"}</h2><button class="icon-btn" id="ed-close">${ICON_X}</button></div>
  ${edit._fromPdf?`<div class="banner" style="margin-top:10px">${edit._fromText?"Vérifie ce que j'ai compris du texte avant d'enregistrer : nom, quantités et rayons.":edit._fromPhoto?"Lecture d'une photo : vérifie bien les quantités et les noms, des erreurs sont possibles (ex. 209 g au lieu de 200 g).":"Vérifie ce que j'ai lu dans le PDF avant d'enregistrer, surtout les noms d'ingrédients et les rayons."}</div>`:""}
  <label class="f">Nom</label><input type="text" id="ed-name" value="${esc(edit.name)}" placeholder="Ex. : Curry de pois chiches">
  <div class="row" style="gap:10px">
    <div class="grow"><label class="f">Pour combien de personnes ?</label><input type="number" id="ed-serv" min="1" value="${esc(edit.servings||"")}"></div>
    <div class="grow"><label class="f">Temps total (min)</label><input type="number" id="ed-time" min="0" value="${esc(edit.prepTime||"")}"></div>
  </div>
  <label class="f">Catégorie</label>
  <div class="chips" id="ed-cats">${CATS.map(c=>`<button type="button" class="chip ${edit.category===c?"on":""}" data-ecat="${c}">${c}</button>`).join("")}</div>
  <label class="f">Saisons <span style="font-weight:400">(aucune = toute l'année)</span></label>
  <div class="chips" id="ed-seasons">${SEASONS.map(s=>`<button type="button" class="chip ${(edit.seasons||[]).includes(s)?"on":""}" data-eseason="${s}">${s}</button>`).join("")}</div>
  <label class="f">Ingrédients <span style="font-weight:400">(laisse la quantité vide pour « selon besoin »)</span></label>
  <div id="ed-ings"></div>
  <button class="btn ghost small" id="ed-add-ing">+ Ingrédient</button>
  <label class="f">Étapes (une par ligne, facultatif)</label>
  <textarea id="ed-steps">${esc((edit.steps||[]).join("\n"))}</textarea>
  <label class="f">Notes (facultatif)</label>
  <textarea id="ed-notes" style="min-height:60px">${esc(edit.notes||"")}</textarea>
  <button class="btn block" id="ed-save" style="margin-top:16px">Enregistrer</button>`);
  renderIngs();
  $("#ed-close").onclick=closeSheet;
  $$("[data-ecat]").forEach(b=>b.onclick=()=>{edit.category=edit.category===b.dataset.ecat?"":b.dataset.ecat;$$("[data-ecat]").forEach(x=>x.classList.toggle("on",x.dataset.ecat===edit.category))});
  $$("[data-eseason]").forEach(b=>b.onclick=()=>{const s=b.dataset.eseason;edit.seasons=(edit.seasons||[]).includes(s)?edit.seasons.filter(x=>x!==s):[...(edit.seasons||[]),s];b.classList.toggle("on")});
  $("#ed-add-ing").onclick=()=>{syncIngs();edit.ingredients.push(blankIng());renderIngs();const all=$$(".ing-name");all[all.length-1].focus()};
  $("#ed-save").onclick=saveEditor;
}
function renderIngs(){
  $("#ed-ings").innerHTML=edit.ingredients.map((i,k)=>`<div class="ing-block"><div class="ing">
    <input type="text" class="ing-name" data-k="${k}" placeholder="Ingrédient" value="${esc(i.name)}">
    <input type="number" class="ing-qty" step="any" min="0" placeholder="Qté" value="${i.qty===null||i.qty===undefined?"":esc(i.qty)}">
    <select class="ing-unit">${UNITS.map(u=>`<option value="${esc(u)}" ${u===(i.unit||"")?"selected":""}>${u||"—"}</option>`).join("")}</select>
    <button class="icon-btn" data-delk="${k}" title="Retirer">${ICON_X}</button>
    <select class="aisle-sel" data-k="${k}">${AISLES.map(a=>`<option ${a===(i.aisle||guessAisle(i.name))?"selected":""}>${esc(a)}</option>`).join("")}</select>
  </div></div>`).join("");
  $$(".ing-name").forEach(inp=>inp.addEventListener("change",()=>{
    const k=+inp.dataset.k;if(edit.ingredients[k]&&edit.ingredients[k].aisleManual)return;
    $(`.aisle-sel[data-k="${k}"]`).value=guessAisle(inp.value)}));
  $$(".aisle-sel").forEach(s=>s.addEventListener("change",()=>{edit.ingredients[+s.dataset.k].aisleManual=true}));
  $$("[data-delk]").forEach(b=>b.onclick=()=>{syncIngs();edit.ingredients.splice(+b.dataset.delk,1);if(!edit.ingredients.length)edit.ingredients.push(blankIng());renderIngs()});
}
function syncIngs(){
  edit.ingredients=[...$$("#ed-ings .ing")].map((b,k)=>{const q=b.querySelector(".ing-qty").value;return{
    name:b.querySelector(".ing-name").value.trim(),qty:q===""?null:Number(q),unit:b.querySelector(".ing-unit").value,
    aisle:b.querySelector(".aisle-sel").value,aisleManual:edit.ingredients[k]&&edit.ingredients[k].aisleManual,
    placard:edit.ingredients[k]?edit.ingredients[k].placard:undefined}});
}
async function saveEditor(){
  syncIngs();
  const name=$("#ed-name").value.trim();
  if(!name){toast("Donne un nom à la recette");$("#ed-name").focus();return}
  const ings=edit.ingredients.filter(i=>i.name).map(({name,qty,unit,aisle,placard})=>({name,qty:qty===null||isNaN(qty)?null:qty,unit,aisle,...(typeof placard==="boolean"?{placard}:{})}));
  if(!ings.length){toast("Ajoute au moins un ingrédient");return}
  const r={id:edit.id,name,servings:Math.max(1,parseInt($("#ed-serv").value)||state.settings.people),
    category:edit.category||"",prepTime:parseInt($("#ed-time").value)||null,ingredients:ings,
    steps:$("#ed-steps").value.split("\n").map(s=>s.trim()).filter(Boolean),notes:$("#ed-notes").value.trim()};
  if((edit.seasons||[]).length)r.seasons=SEASONS.filter(s=>edit.seasons.includes(s));
  if(edit.tags)r.tags=edit.tags;
  if(edit.source)r.source=edit.source;
  const token=ghToken();
  if(token){
    const btn=$("#ed-save");btn.disabled=true;btn.innerHTML='<div class="spinner"></div> Enregistrement sur GitHub…';
    try{
      const isNew=!repoRecipes.some(x=>x.id===r.id);
      repoRecipes=await updateRecipes(token,list=>{const i=list.findIndex(x=>x.id===r.id);if(i>=0)list[i]=r;else list.push(r);return list},
        `${isNew?"Ajout":"Modification"} de la recette « ${r.name} »`);
      Local.put("myrecipes",Local.get("myrecipes",[]).filter(x=>x.id!==r.id));
      mergeRecipes();renderAll();closeSheet();toast("Recette enregistrée pour tout le foyer");
    }catch(e){
      btn.disabled=false;btn.textContent="Réessayer";
      saveLocal(r);
      toast((e.message||"Erreur GitHub")+" : gardée sur ce téléphone pour l'instant");
    }
    return;
  }
  saveLocal(r);closeSheet();toast("Recette enregistrée sur ce téléphone");
}
function saveLocal(r){
  const mine=Local.get("myrecipes",[]);const i=mine.findIndex(x=>x.id===r.id);
  if(i>=0)mine[i]=r;else mine.push(r);
  Local.put("myrecipes",mine);mergeRecipes();renderAll();
}

let pdfjsLib=null, tesseractP=null;
async function getPdfjs(){
  if(!pdfjsLib){pdfjsLib=await import("./lib/pdf.min.mjs");pdfjsLib.GlobalWorkerOptions.workerSrc=new URL("./lib/pdf.worker.min.mjs",location.href).href}
  return pdfjsLib;
}
function getTesseract(){
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  if(!tesseractP)tesseractP=new Promise((res,rej)=>{
    const s=document.createElement("script");
    s.src="https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
    s.onload=()=>res(window.Tesseract);s.onerror=()=>{tesseractP=null;rej(new Error("tesseract"))};
    document.head.appendChild(s);
  });
  return tesseractP;
}
function setStatus(t){const el=$("#imp-status");if(el)el.textContent=t}
async function shrinkImage(file,max=2200){
  const url=URL.createObjectURL(file);
  try{
    const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
    const sc=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
    const c=document.createElement("canvas");c.width=Math.round(img.naturalWidth*sc);c.height=Math.round(img.naturalHeight*sc);
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);return c;
  }finally{URL.revokeObjectURL(url)}
}
async function ocr(canvas){
  setStatus("Chargement de la lecture de texte (la première fois, ça peut prendre une minute)…");
  const T=await getTesseract();
  const {data}=await T.recognize(canvas,"fra",{logger:m=>{if(m.status==="recognizing text")setStatus(`Lecture du texte… ${Math.round(m.progress*100)} %`)}});
  return data.text||"";
}
async function pdfToCanvas(pdfjs,data){
  const doc=await pdfjs.getDocument({data,isEvalSupported:false}).promise;
  const page=await doc.getPage(1);const vp=page.getViewport({scale:2});
  const c=document.createElement("canvas");c.width=vp.width;c.height=vp.height;
  await page.render({canvasContext:c.getContext("2d"),viewport:vp}).promise;return c;
}
async function importFile(file){
  const isPdf=file.type==="application/pdf"||/\.pdf$/i.test(file.name);
  const isImg=/^image\//.test(file.type)||/\.(jpe?g|png|heic|heif|webp)$/i.test(file.name);
  openSheet(`<h2>Lecture de la recette…</h2><div class="row" style="margin-top:14px;align-items:flex-start"><div class="spinner" style="color:var(--accent);flex:none"></div><span class="sub" id="imp-status">${esc(file.name||"")}</span></div>`);
  let parsed=null,fromPhoto=false;
  try{
    if(isPdf){
      setStatus("Lecture du PDF…");
      const pdfjs=await getPdfjs();
      const data=new Uint8Array(await file.arrayBuffer());
      const pages=await extractItems(pdfjs,data.slice());
      if(pages.flat().length){
        parsed=parseRecipeItems(pages);
        if(!parsed.ingredients.length){const alt=parseRecipeText(itemsToText(pages));if(alt.ingredients.length)parsed=alt}
      }else{fromPhoto=true;parsed=parseRecipeText(await ocr(await pdfToCanvas(pdfjs,data)))}
    }else if(isImg){
      fromPhoto=true;setStatus("Préparation de la photo…");
      parsed=parseRecipeText(await ocr(await shrinkImage(file)));
    }else throw new Error("format");
    if(!parsed||(!parsed.name&&!parsed.ingredients.length))throw new Error("rien");
    parsed.ingredients=parsed.ingredients.map(i=>({...i,aisle:guessAisle(i.name)}));
    if(!parsed.ingredients.length)toast("Ingrédients non trouvés : ajoute-les à la main");
    openEditor({id:"local-"+uid(),category:"",...parsed,_fromPdf:true,_fromPhoto:fromPhoto});
  }catch(e){
    console.error(e);
    const msg=e&&e.message==="tesseract"?"Je n'ai pas pu charger la lecture de photos : vérifie ta connexion internet et réessaie."
      :e&&e.message==="format"?"Ce type de fichier n'est pas pris en charge : choisis une photo ou un PDF."
      :e&&e.name==="EncodingError"||/heic/i.test(file.name||"")?"Je n'arrive pas à ouvrir cette photo. Réessaie en prenant la photo directement depuis le bouton."
      :"Je n'ai pas trouvé de recette lisible dans ce fichier.";
    openSheet(`<h2>Import impossible</h2><p class="sub">${msg} Tu peux aussi saisir la recette à la main.</p><button class="btn block" id="pdf-manual" style="margin-top:12px">Saisir à la main</button>`);
    $("#pdf-manual").onclick=()=>openEditor();
  }
}
$("#pdf-input").onchange=e=>{const f=e.target.files&&e.target.files[0];e.target.value="";if(f)importFile(f)};
$("#add-form").onclick=()=>openEditor();
$("#add-text").onclick=()=>{
  const canRead=!!(navigator.clipboard&&navigator.clipboard.readText);
  openSheet(`<div class="row"><h2 class="grow">Coller un texte</h2><button class="icon-btn" id="tx-close">${ICON_X}</button></div>
  <p class="sub">Légende Instagram ou TikTok, recette copiée d'un site, d'un message… Sur Instagram : appuie longuement sur la légende (ou « … » puis « Copier »).</p>
  ${canRead?`<button class="btn ghost block" id="tx-paste" style="margin-top:6px">Coller ce que j'ai copié</button>`:""}
  <textarea id="tx-text" style="min-height:220px;margin-top:10px" placeholder="Colle le texte de la recette ici…"></textarea>
  <button class="btn block" id="tx-go" style="margin-top:12px">Lire la recette</button>`);
  $("#tx-close").onclick=closeSheet;
  const tp=$("#tx-paste");
  if(tp)tp.onclick=async()=>{try{const t=await navigator.clipboard.readText();if(t){$("#tx-text").value=t}else toast("Rien à coller")}catch(e){toast("Appuie longuement dans la zone de texte puis « Coller »");$("#tx-text").focus()}};
  $("#tx-go").onclick=()=>{
    const t=$("#tx-text").value.trim();
    if(t.length<15){toast("Colle le texte complet de la recette");return}
    const parsed=parseRecipeText(cleanPastedText(t));
    if(!parsed.ingredients.length&&!parsed.steps.length){toast("Je n'ai pas trouvé de recette dans ce texte");return}
    parsed.ingredients=parsed.ingredients.map(i=>({...i,aisle:guessAisle(i.name)}));
    if(!parsed.ingredients.length)toast("Ingrédients non trouvés : ajoute-les à la main");
    openEditor({id:"local-"+uid(),category:"",...parsed,_fromPdf:true,_fromText:true});
  };
};
function renderGitHub(){
  const token=ghToken(),mine=Local.get("myrecipes",[]);
  const el=$("#gh-body");if(!el)return;
  if(token){
    el.innerHTML=`<div class="sub">${state.ghError?`<b style="color:var(--accent)">${esc(state.ghError)}</b>`:`<b style="color:var(--green)">Connecté</b> : les recettes, le menu, la liste de courses et les menus enregistrés sont partagés avec tout le foyer (dépôt ${esc(REPO)}).`}</div>
      <div class="sub" style="margin-top:6px">${state.sync==="erreur"?`<b style="color:var(--accent)">Partage du menu en échec : ${esc(state.syncError)}</b>`:state.sync==="ok"?`Menu et liste à jour (${new Date(lastSync).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})})`:"Menu et liste : synchronisation…"}</div>
      <button class="btn ghost small" id="gh-sync" style="margin-top:10px">Mettre à jour maintenant</button>
      ${mine.length?`<button class="btn block" id="gh-upload" style="margin-top:10px">Envoyer ${mine.length} recette${mine.length>1?"s":""} du téléphone sur GitHub</button>`:""}
      <button class="btn ghost small" id="gh-remove" style="margin-top:10px">Retirer la clé de ce téléphone</button>`;
    $("#gh-remove").onclick=()=>{Local.put("ghtoken","");state.sync="";loadRecipes();toast("Clé retirée")};
    $("#gh-sync").onclick=()=>{syncNow();loadRecipes()};
    const up=$("#gh-upload");if(up)up.onclick=uploadLocal;
  }else{
    el.innerHTML=`<div class="sub">Sans clé, les recettes que tu ajoutes restent sur ce téléphone. Colle ici ta clé GitHub (elle commence par <code>github_pat_</code>) pour les partager avec le foyer.</div>
      <input type="password" id="gh-token" placeholder="github_pat_…" autocomplete="off" style="margin-top:10px">
      <button class="btn small" id="gh-save" style="margin-top:10px">Connecter</button>`;
    $("#gh-save").onclick=async()=>{
      const t=$("#gh-token").value.trim();
      if(!/^(github_pat_|ghp_)/.test(t)){toast("Ce n'est pas une clé GitHub (github_pat_…)");return}
      const b=$("#gh-save");b.disabled=true;b.textContent="Vérification…";
      try{await checkToken(t)}catch(e){b.disabled=false;b.textContent="Connecter";toast(e.message||"Clé refusée");return}
      Local.put("ghtoken",t);toast("Clé GitHub enregistrée");
      await loadRecipes();
      syncNow();
      if(Local.get("myrecipes",[]).length)uploadLocal();
    };
  }
}
async function uploadLocal(){
  const mine=Local.get("myrecipes",[]);if(!mine.length)return;
  const b=$("#gh-upload");if(b){b.disabled=true;b.innerHTML='<div class="spinner"></div> Envoi…'}
  try{
    repoRecipes=await updateRecipes(ghToken(),list=>{for(const r of mine){const {local,...clean}=r;const i=list.findIndex(x=>x.id===r.id);if(i>=0)list[i]=clean;else list.push(clean)}return list},
      `Ajout de ${mine.length} recette${mine.length>1?"s":""} depuis le téléphone`);
    Local.put("myrecipes",[]);mergeRecipes();renderAll();
    toast(`${mine.length} recette${mine.length>1?"s":""} envoyée${mine.length>1?"s":""} au foyer`);
  }catch(e){toast(e.message||"Erreur GitHub");renderAll()}
}
$("#export-mine").onclick=async()=>{
  const mine=Local.get("myrecipes",[]);
  if(!mine.length){toast("Aucune recette ajoutée sur ce téléphone");return}
  const txt=JSON.stringify(mine,null,2);
  try{await navigator.clipboard.writeText(txt);toast(`${mine.length} recette${mine.length>1?"s":""} copiée${mine.length>1?"s":""}`)}
  catch(e){openSheet(`<h2>Mes recettes</h2><p class="sub">Sélectionne et copie le texte :</p><textarea style="min-height:300px">${esc(txt)}</textarea>`)}
};

/* ============ Démarrage ============ */
readShareHash();
setTab("menu");
renderAll();
loadRecipes();
syncNow();
