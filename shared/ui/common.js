/* ===================== shared page plumbing =====================
   Every page (app, Monte Carlo, Stay or go, Tax rules) is served from the same origin, so they
   share one copy of the pilot's sheet data and levers in this browser's storage. Nothing leaves
   the phone except the request to the pilot's own Apps Script. */
var STORE_KEY = "cio.public.data.v1", CFG_KEY = "cio.public.sheet.v1", LEVER_KEY = "cio.public.levers.v1";
var $ = id => document.getElementById(id);
var esc = s => String(s==null?"":s).replace(/[&<>"]/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
var fmt$ = n => (n<0?"−":"")+"$"+Math.round(Math.abs(+n||0)).toLocaleString("en-US");
var fmtK = n => { const a=Math.abs(+n||0), s=n<0?"−":""; return a>=1e6 ? s+"$"+(a/1e6).toFixed(a>=1e7?1:2)+"M" : a>=1e3 ? s+"$"+Math.round(a/1e3)+"k" : s+"$"+Math.round(a); };
var fmtP = (n,d) => ((+n||0)*100).toFixed(d==null?1:d)+"%";
function store(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } }
function recall(k){ try{ return JSON.parse(localStorage.getItem(k)||"null"); }catch(e){ return null; } }
function sheetCfg(){ return recall(CFG_KEY)||{}; }

/* Load whatever this browser has (the last pull, or the sample pilot), then restore moved levers. */
function bootData(){
  const D = recall(STORE_KEY) || SAMPLE;
  loadData(D);
  const L = recall(LEVER_KEY);
  if(L && L.forProfile===profileStamp()) Object.assign(S, L.S||{});
  restorePayOver(); restoreEduOver();
  return D;
}
/* Airline pay the pilot typed in, year by year. It has its own key so it outlives a new pull and a lever reset
   (levers are dropped whenever the Profile changes); it is cleared only for the sample pilot or a different sheet. */
var PAY_KEY = "cio.public.payOver.v1";
function restorePayOver(){
  const P = recall(PAY_KEY);
  PAY_OVER = P && P.over && !isSample() && (!P.sheet || !DATA.sheet || P.sheet===DATA.sheet) ? P.over : {};
}
function setPayOver(y, v){
  if(v==null) delete PAY_OVER[y]; else PAY_OVER[y]=Math.round(v);
  if(isSample()) return;               /* the sample pilot's figures live only until the page reloads */
  if(Object.keys(PAY_OVER).length) store(PAY_KEY, {sheet:(DATA&&DATA.sheet)||"", over:PAY_OVER});
  else try{ localStorage.removeItem(PAY_KEY); }catch(e){}
}
/* School years edited on the Goals tab, by child. Like typed-in pay they have their own key, so they outlive a new
   pull and a lever reset; each child's edit lapses by itself once the sheet's school years for that child change
   (see schoolFor() in plan.js). Cleared only for the sample pilot or a different sheet. */
var EDU_KEY = "cio.public.eduOver.v1";
function restoreEduOver(){
  const P = recall(EDU_KEY);
  EDU_OVER = P && P.over && !isSample() && (!P.sheet || !DATA.sheet || P.sheet===DATA.sheet) ? P.over : {};
}
function setEduOver(name, o){
  const key=String(name).toLowerCase();
  if(o==null) delete EDU_OVER[key]; else EDU_OVER[key]=o;
  if(isSample()) return;               /* the sample pilot's edits live only until the page reloads */
  if(Object.keys(EDU_OVER).length) store(EDU_KEY, {sheet:(DATA&&DATA.sheet)||"", over:EDU_OVER});
  else try{ localStorage.removeItem(EDU_KEY); }catch(e){}
}
/* "$131,500", "131500", "131.5k" → 131500; blank → null (back to the projection); nonsense → NaN. */
function parsePay(t){
  const s=String(t==null?"":t).trim().toLowerCase().replace(/[$,\s]/g,"");
  if(!s) return null;
  const m=/^(\d+(?:\.\d+)?)(k|m)?$/.exec(s);
  if(!m) return NaN;
  return +m[1]*(m[2]==="k"?1e3:m[2]==="m"?1e6:1);
}
function profileStamp(){ return DATA && DATA.profile ? JSON.stringify(DATA.profile).length+":"+(DATA.asOf||"") : "sample"; }
function saveLevers(){ store(LEVER_KEY, {forProfile:profileStamp(), S}); }
function resetLevers(){ try{ localStorage.removeItem(LEVER_KEY); }catch(e){} loadData(DATA); }
function isSample(){ return !DATA || DATA.sample; }

/* Pull the CIO Sheet through the pilot's Apps Script web app: GET url?token=… returns one JSON document. */
async function pullSheet(url, token){
  const cfg = sheetCfg();
  url = (url||cfg.url||"").trim(); token = (token||cfg.token||"").trim();
  if(!url) throw new Error("Add your Apps Script URL in Settings first.");
  if(!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) throw new Error("That doesn't look like an Apps Script web app URL (it should start with https://script.google.com/).");
  if(/\/dev\/?$/.test(url)) throw new Error("That's the Apps Script test URL (ends in /dev), which only works signed in to Google. Use the Web app URL ending in /exec: in Apps Script, Deploy → Manage deployments.");
  const target = url + (url.includes("?")?"&":"?") + "token=" + encodeURIComponent(token) + "&v=1&t=" + Date.now();
  const res = await fetch(target, {credentials:"omit", redirect:"follow"});
  if(!res.ok) throw new Error("The sheet answered HTTP "+res.status+".");
  const text = (await res.text()).trim();
  let D; try{ D = JSON.parse(text); }catch(e){ throw new Error("The sheet didn't send JSON. Check the URL is the Web app URL ending in /exec (Apps Script → Deploy → Manage deployments) and that the deployment's Who has access is Anyone."); }
  if(D.error) throw new Error(D.error);
  if(!D.profile) throw new Error("No Profile data came back. Check the Profile tab.");
  delete D.sample;
  keepPrior(recall(STORE_KEY), D);
  store(STORE_KEY, D);
  loadData(D);
  restorePayOver(); restoreEduOver();
  if(typeof takeDivCal==="function" && D.divCalendar){ try{ takeDivCal(D); }catch(e){} }
  return D;
}
/* The book Attribution compares against: the last pull from an earlier day. A pull on a new day turns the
   book it replaces into the prior; a second pull the same day keeps the prior it already had. */
var PRIOR_KEY = "cio.public.prior.v1";
function keepPrior(old, D){
  if(!old || old.sample || !old.asOf || !D.asOf || old.asOf===D.asOf || !(old.portfolio||[]).length) return;
  if(D.sheet && old.sheet && D.sheet!==old.sheet){ try{ localStorage.removeItem(PRIOR_KEY); }catch(e){} return; }   /* a different sheet */
  store(PRIOR_KEY, {asOf:old.asOf, portfolio:old.portfolio});
}
function priorData(){ return isSample() ? (SAMPLE.prior||null) : recall(PRIOR_KEY); }
function useSample(){ try{ localStorage.removeItem(STORE_KEY); localStorage.removeItem(LEVER_KEY); localStorage.removeItem(PRIOR_KEY); localStorage.removeItem(PAY_KEY); localStorage.removeItem(EDU_KEY); }catch(e){} PAY_OVER={}; EDU_OVER={}; loadData(SAMPLE); }

/* Toasts, as in the CIO Workstation: a short status line above the tab bar, with an optional action
   ("Open", "Undo") and a red tone for failures. toast(msg, ms) still works. {ms:0} keeps it up until
   the next toast or hideToast(), which is how a refresh shows that it's still working. */
var TOAST_TIMER=0;
function toast(msg, opts){
  if(typeof opts==="number") opts={ms:opts};
  opts=opts||{};
  if(typeof document==="undefined" || !document.body) return;
  let t=$("toast");
  if(!t){ t=document.createElement("div"); t.id="toast"; t.className="toast"; t.setAttribute("role","status"); t.setAttribute("aria-live","polite"); document.body.appendChild(t); }
  clearTimeout(TOAST_TIMER);
  t.innerHTML="";
  if(opts.busy){ const sp=document.createElement("i"); sp.className="spin"; sp.setAttribute("aria-hidden","true"); t.appendChild(sp); }
  const m=document.createElement("span"); m.textContent=msg; t.appendChild(m);
  if(opts.action){
    const b=document.createElement("button"); b.type="button"; b.textContent=opts.action.label;
    b.onclick=()=>{ hideToast(); try{ opts.action.run(); }catch(e){ console.error(e); } };
    t.appendChild(b);
  }
  t.className="toast on"+(opts.tone?" "+opts.tone:"");
  const ms = opts.ms===0 ? 0 : (opts.ms || (opts.action ? 6000 : 2600));
  if(ms) TOAST_TIMER=setTimeout(hideToast, ms);
}
function hideToast(){ clearTimeout(TOAST_TIMER); const t=$("toast"); if(t) t.className="toast"; }

/* Pull-to-refresh, as in the CIO Workstation: at the top of a page, pull down past the mark and let go.
   isOn() says whether the current screen takes the gesture; run() returns a promise. */
var PTR_ARM=72;
function initPullToRefresh(isOn, run, words){
  if(typeof document==="undefined" || !document.body || !("ontouchstart" in window)) return;
  words=Object.assign({pull:"Pull to refresh", release:"Release to refresh", busy:"Refreshing…"}, words||{});
  const ind=document.createElement("div"); ind.id="ptr"; ind.setAttribute("aria-hidden","true"); document.body.appendChild(ind);
  let x0=0, y0=0, pull=0, live=false, decided=false, busy=false;
  const paint=(txt, y)=>{ ind.textContent=txt; ind.style.transform=`translate(-50%, ${y}px)`; ind.classList.toggle("on", y>0 || busy); };
  const reset=()=>{ live=false; decided=false; pull=0; if(!busy) paint("", -60); };
  document.addEventListener("touchstart", e=>{
    if(e.touches.length!==1 || busy || window.scrollY>0 || !isOn()
       || e.target.closest("input,select,textarea,.sheet,.scroll,[data-noptr]")){ live=false; return; }
    x0=e.touches[0].clientX; y0=e.touches[0].clientY; live=true; decided=false; pull=0;
  }, {passive:true});
  document.addEventListener("touchmove", e=>{
    if(!live) return;
    const dx=e.touches[0].clientX-x0, dy=e.touches[0].clientY-y0;
    if(!decided){
      if(Math.abs(dx)<8 && Math.abs(dy)<8) return;
      decided=true;
      if(dy<=0 || Math.abs(dx)>Math.abs(dy) || window.scrollY>0){ live=false; return; }   /* sideways or upward: not a pull */
    }
    pull=Math.min(140, dy*0.5);
    if(e.cancelable) e.preventDefault();
    paint(pull>=PTR_ARM ? words.release : words.pull, pull-40);
  }, {passive:false});
  document.addEventListener("touchend", ()=>{
    if(!live) return;
    const go=pull>=PTR_ARM; reset();
    if(go){ busy=true; paint(words.busy, 16);
      Promise.resolve().then(run).finally(()=>{ busy=false; paint("", -60); }); }
  });
  document.addEventListener("touchcancel", reset);
  paint("", -60);
}

/* Header shared by the standalone pages. */
function pageHeader(active){
  const who = isSample() ? `<span class="chip warn">Sample pilot</span>` : `<span class="chip">${esc((DATA.profile||{}).name||"")} · ${esc(DATA.asOf||"")}</span>`;
  return `<div class="wrap"><div class="brand">CIO <small>for pilots</small></div><div>${who}</div></div>`;
}

/* ---------- bottom tab bar and the More sheet, on every page, as in the CIO Workstation ----------
   The app's tabs sit along the bottom of every page. Monte Carlo, Stay or go and Tax rules are reached only
   from More, which opens a bottom sheet: a grab handle, one row per place with a line saying what it's for,
   and Cancel. Tap outside it or swipe it down to close. On the separate pages More stays highlighted. */
var TABS_BAR = [
  ["home","Home",'<path d="M3 11l9-7 9 7v9H3z"/>'],
  ["book","Book",'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 4v16"/>'],
  ["alloc","Mix",'<circle cx="12" cy="12" r="8"/><path d="M12 4v8l6 5"/>'],
  ["tax","Tax",'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'],
  ["plan","Plan",'<path d="M3 20l6-7 4 4 8-10"/>'],
  ["goals","Goals",'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>'],
  ["more","More",'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>']];
var MORE_ITEMS = [
  {key:"career", label:"Career options", note:"Last year, days away, seat and fleet changes, raises", tab:"career"},
  {key:"mc",   label:"Monte Carlo", note:"Paths, the chance it lasts, safe spending", href:"../montecarlo/?v=@@V@@"},
  {key:"stay", label:"Stay or go",  note:"Each year flying against time at home",   href:"../stay-or-go/?v=@@V@@"},
  {key:"taxr", label:"Tax rules",   note:"Federal and all 50 states",                href:"../tax/?v=@@V@@"},
  {key:"div",  label:"Dividends",   note:"Calendar and tax character",               tab:"div"},
  {key:"set",  label:"Link my sheet", note:"Apps Script URL, token, install",        tab:"set"}];
var NAV = {onTab:null, here:null};
function tabBarHTML(active){
  return `<nav id="tabbar" aria-label="Sections">${TABS_BAR.map(([k,l,icon])=>
    `<button type="button" data-tab="${k}" class="${k===active?"on":""}" ${k===active?'aria-current="page"':""}><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${l}</button>`).join("")}</nav>`;
}
/* onTab: the app passes showTab; the separate pages leave it out, so a tab opens the app at that tab. */
function mountNav(active, onTab, here){
  NAV.onTab=onTab||null; NAV.here=here||null;
  let bar=$("tabbar"); if(bar) bar.remove();
  document.body.insertAdjacentHTML("beforeend", tabBarHTML(active));
  $("tabbar").addEventListener("click", e=>{
    const b=e.target.closest("button[data-tab]"); if(!b) return;
    const t=b.dataset.tab;
    if(t==="more") return openMore();
    if(NAV.onTab) NAV.onTab(t); else location.href="../app/?v=@@V@@#"+t;
  });
}
function openMore(){
  closeMore();
  const bg=document.createElement("div"); bg.className="sheet-bg on"; bg.id="moreBg";
  const sh=document.createElement("div"); sh.className="sheet on"; sh.id="moreSheet"; sh.setAttribute("role","dialog"); sh.setAttribute("aria-label","More");
  sh.innerHTML=`<div class="sheetGrip" aria-hidden="true"></div><h3 class="sheetTitle">More</h3>`
    + MORE_ITEMS.map(i=>`<button type="button" data-k="${i.key}" class="${i.key===NAV.here?"here":""}">${i.label}<small>${i.note}</small></button>`).join("")
    + `<button type="button" class="cancel">Cancel</button>`;
  document.body.append(bg, sh);
  document.documentElement.classList.add("sheet-open");
  bg.onclick=closeMore;
  sh.addEventListener("click", e=>{
    const b=e.target.closest("button"); if(!b) return;
    if(b.classList.contains("cancel")) return closeMore();
    const it=MORE_ITEMS.find(i=>i.key===b.dataset.k); if(!it) return;
    closeMore();
    if(it.key===NAV.here) return;
    if(it.tab){ if(NAV.onTab) NAV.onTab(it.tab); else location.href="../app/?v=@@V@@#"+it.tab; }
    else location.href=it.href;
  });
  /* swipe down to close */
  let y0=null, dy=0;
  sh.addEventListener("touchstart", e=>{ y0=e.touches[0].clientY; dy=0; }, {passive:true});
  sh.addEventListener("touchmove", e=>{ if(y0==null) return; dy=Math.max(0, e.touches[0].clientY-y0); sh.style.transform=dy?`translateY(${dy}px)`:""; }, {passive:true});
  sh.addEventListener("touchend", ()=>{ sh.style.transform=""; if(y0!=null && dy>90) closeMore(); y0=null; dy=0; });
  document.addEventListener("keydown", moreKey);
  const first=sh.querySelector("button"); if(first) first.focus({preventScroll:true});
}
function moreKey(e){ if(e.key==="Escape") closeMore(); }
function closeMore(){
  ["moreSheet","moreBg"].forEach(id=>{ const el=$(id); if(el) el.remove(); });
  document.documentElement.classList.remove("sheet-open");
  document.removeEventListener("keydown", moreKey);
}
function moreOpen(){ return !!$("moreSheet"); }

function sampleBanner(){
  return isSample() ? `<div class="banner">You're looking at a <b>sample pilot</b>. Make your own copy of the CIO Sheet, fill in the Profile tab, and link it in the app's Settings to see your numbers.</div>` : "";
}
/* A lever row: [key, label, min, max, step, kind] — kind: $, %, y (year), n (number), d (days) */
function leverRow(k, label, min, max, step, kind, onchange){
  const id="lv_"+k, v=S[k];
  const show = x => kind==="$" ? fmtK(x) : kind==="%" ? fmtP(x) : kind==="d" ? x+" days" : kind==="up" ? (x>=max?"No change":String(x)) : String(x);
  setTimeout(()=>{
    const el=$(id), out=$(id+"_o"); if(!el) return;
    el.addEventListener("input", ()=>{ S[k]=+el.value; out.textContent=show(S[k]); saveLevers(); if(onchange) onchange(k); });
  });
  return `<div class="lv"><label for="${id}">${label}</label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"><output id="${id}_o">${show(v)}</output></div>`;
}
function stateSelect(id, val){
  return `<select id="${id}">${STATE_CODES.map(c=>`<option value="${c}" ${c===val?"selected":""}>${STATES[c].n}</option>`).join("")}</select>`;
}
/* Simple line / band chart in SVG. series: [{pts:[[x,y]...], cls, w}], band: [{x, lo, hi}] */
function lineChart(opt){
  const W=opt.w||700, H=opt.h||260, pl=56, pr=12, pt=10, pb=26;
  const xs=opt.xs, x0=xs[0], x1=xs[xs.length-1];
  let ymax=opt.ymax||0; (opt.series||[]).forEach(s=>s.pts.forEach(p=>ymax=Math.max(ymax,p[1]))); (opt.band||[]).forEach(b=>ymax=Math.max(ymax,b.hi));
  ymax = ymax>0 ? ymax*1.05 : 1;
  const X=x=>pl+(W-pl-pr)*(x-x0)/Math.max(1,x1-x0), Y=y=>pt+(H-pt-pb)*(1-y/ymax);
  let g="";
  for(let i=0;i<=4;i++){ const v=ymax*i/4; g+=`<line class="gl" x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${pl-6}" y="${Y(v)+4}" text-anchor="end">${fmtK(v)}</text>`; }
  const step=Math.max(1,Math.ceil((x1-x0)/8));
  for(let x=x0;x<=x1;x+=step) g+=`<text class="ax" x="${X(x)}" y="${H-8}" text-anchor="middle">${x}</text>`;
  if(opt.band && opt.band.length){
    const up=opt.band.map(b=>`${X(b.x)},${Y(b.hi)}`).join(" "), dn=opt.band.slice().reverse().map(b=>`${X(b.x)},${Y(b.lo)}`).join(" ");
    g+=`<polygon points="${up} ${dn}" fill="var(--green)" opacity=".14"/>`;
  }
  (opt.series||[]).forEach(s=>{ g+=`<polyline fill="none" stroke="${s.color||"var(--green)"}" stroke-width="${s.w||2}" ${s.dash?'stroke-dasharray="5 4"':""} points="${s.pts.map(p=>X(p[0])+","+Y(p[1])).join(" ")}"/>`; });
  (opt.marks||[]).forEach(m=>{ g+=`<line x1="${X(m.x)}" x2="${X(m.x)}" y1="${pt}" y2="${H-pb}" stroke="var(--time)" stroke-dasharray="3 3"/><text class="ax" x="${X(m.x)+4}" y="${pt+10}">${esc(m.label)}</text>`; });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opt.label||"chart")}">${g}</svg>`;
}
/* Projected wealth by account, stacked, with a Monte Carlo cone. Tap or hover a year for the breakdown.
   opt: {rows, mc:{med,lo,hi:{year:future $}, loLabel, hiLabel, coneLabel}|null, defl:(y)=>index, marks:[{age,label}], label}
   rows carry y, age, pre, roth, tx, cash, total, united, seat, fleet (project()'s rows). With mc the stack's
   top is the Monte Carlo median, split across accounts in the projection's proportions for that year.
   The cone and today's / future dollars are kept on this phone for every chart. */
var WC_KEY = "cio.public.wchart.v1";
var WC_LAYERS = [
  {k:"pre",  label:"Pre-tax 401(k) / IRA", c:"var(--s1)"},
  {k:"roth", label:"Roth and HSA",         c:"var(--s2)"},
  {k:"tx",   label:"Taxable brokerage",    c:"var(--s3)"},
  {k:"cash", label:"Cash",                 c:"var(--s4)"}
];
function wcPrefs(){ return Object.assign({cone:true, real:true}, recall(WC_KEY)||{}); }
function wcStage(r){
  if(r.united>0) return (r.seat==="CA"?"Captain":"First Officer")+(r.fleet?" "+r.fleet:"");
  return "Not flying";
}
function wcNiceMax(v){
  if(!(v>0)) return 1;
  const p=Math.pow(10, Math.floor(Math.log10(v))), m=v/p;
  return (m<=1?1:m<=1.5?1.5:m<=2?2:m<=2.5?2.5:m<=3?3:m<=4?4:m<=5?5:m<=6?6:m<=8?8:10)*p;
}
function wealthChart(id, opt){
  const host=$(id); if(!host) return;
  host.__wc=opt; host.classList.add("wc");
  if(!host.__wcInit){
    host.__wcInit=true;
    let t=null;
    window.addEventListener("resize", ()=>{ clearTimeout(t); t=setTimeout(()=>{ if(host.__wc && host.offsetParent) wcDraw(host); }, 120); });
  }
  wcDraw(host);
}
function wcDraw(host){
  const opt=host.__wc, P=wcPrefs(), rows=opt.rows||[];
  if(!rows.length){ host.innerHTML=""; return; }
  const M=opt.mc, C = P.cone && M ? M : null;
  const f = r => P.real && opt.defl ? 1/opt.defl(r.y) : 1;
  const layers = WC_LAYERS.filter(L=>rows.some(r=>r[L.k]>0.5));
  let mix=null;                                  /* last year's account mix, for a year the projection is empty */
  const pts = rows.map(r=>{
    const k=f(r), own=layers.map(L=>Math.max(0,r[L.k])), sum=own.reduce((a,b)=>a+b,0);
    if(sum>0) mix=own.map(v=>v/sum);
    const top = M ? (M.med[r.y]||0) : sum, sh = mix || own.map((v,i)=>i===0?1:0);
    let acc=0; const st=layers.map((L,i)=>{ const lo=acc; acc+=(M ? top*sh[i] : own[i])*k; return [lo,acc]; });
    return {r, st, tot:acc, up:C?(C.hi[r.y]||0)*k:null, dn:C?(C.lo[r.y]||0)*k:null}; });

  const W=Math.max(300, Math.round(host.clientWidth||700)), narrow=W<480;
  const H=Math.round(Math.min(340, Math.max(230, W*.62))), pl=narrow?46:58, pr=narrow?8:14, pt=18, pb=28;
  let ymax=0; pts.forEach(p=>ymax=Math.max(ymax, p.tot, p.up||0));
  ymax=wcNiceMax(ymax*1.02);
  const a0=rows[0].age, a1=rows[rows.length-1].age;
  const X=a=>pl+(W-pl-pr)*(a-a0)/Math.max(1,a1-a0), Y=v=>pt+(H-pt-pb)*(1-v/ymax);
  const fx=n=>n.toFixed(1);
  let g="", mkLanes=0;
  for(let i=0;i<=5;i++){ const v=ymax*i/5; g+=`<line class="gl" x1="${pl}" x2="${W-pr}" y1="${fx(Y(v))}" y2="${fx(Y(v))}"/><text class="ax" x="${pl-6}" y="${fx(Y(v)+4)}" text-anchor="end">${fmtK(v)}</text>`; }
  const span=a1-a0, every = span>40 ? 10 : span>16 ? 5 : 2, ticks=[a0];
  for(let a=Math.ceil((a0+1)/every)*every; a<a1; a+=every) if(a-a0>=every*.8 && a1-a>=every*.8) ticks.push(a);
  if(a1>a0) ticks.push(a1);
  ticks.forEach(a=>{ g+=`<text class="ax" x="${fx(X(a))}" y="${H-9}" text-anchor="middle">${a}</text>`; });
  /* stacked areas, a thin surface-colored edge between them */
  layers.forEach((L,i)=>{
    const top=pts.map(p=>fx(X(p.r.age))+","+fx(Y(p.st[i][1]))).join(" ");
    const bot=pts.slice().reverse().map(p=>fx(X(p.r.age))+","+fx(Y(p.st[i][0]))).join(" ");
    g+=`<polygon points="${top} ${bot}" fill="${L.c}" opacity=".9" stroke="var(--card)" stroke-width="1" stroke-linejoin="round"/>`;
  });
  g+=`<polyline fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" points="${pts.map(p=>fx(X(p.r.age))+","+fx(Y(p.tot))).join(" ")}"/>`;
  if(C){
    g+=`<polyline fill="none" stroke="var(--ink2)" stroke-width="2" stroke-dasharray="6 4" points="${pts.map(p=>fx(X(p.r.age))+","+fx(Y(p.up))).join(" ")}"/>`;
    g+=`<polyline fill="none" stroke="var(--mute)" stroke-width="2" stroke-dasharray="2 4" stroke-linecap="round" points="${pts.map(p=>fx(X(p.r.age))+","+fx(Y(p.dn))).join(" ")}"/>`;
  }
  /* age markers; a label that would run into the one before it drops to the next line */
  let mk="";
  { let ends=[]; (opt.marks||[]).filter(m=>m.age>a0 && m.age<=a1).sort((a,b)=>a.age-b.age).forEach(m=>{
      const x=X(m.age), w=m.label.length*6+8, right = x+w > W-pr;
      const x0=right?x-w:x, x1=right?x:x+w;
      let lane=0; while(ends[lane]!=null && ends[lane] > x0) lane++;
      ends[lane]=x1;
      mk+=`<line x1="${fx(x)}" x2="${fx(x)}" y1="${pt}" y2="${H-pb}" stroke="var(--time)" stroke-width="1" stroke-dasharray="3 3"/>`
        +`<text class="mk" x="${fx(right?x-4:x+4)}" y="${pt-6-lane*13}" text-anchor="${right?"end":"start"}">${esc(m.label)}</text>`;
    });
    mkLanes=Math.max(0, ends.length-1);
  }
  g+=mk;
  g+=`<g class="hv" style="display:none"><line x1="0" x2="0" y1="${pt}" y2="${H-pb}" stroke="var(--ink)" stroke-width="1"/><circle r="5" cx="0" cy="0" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/></g>`;
  g+=`<rect class="hit" x="${pl}" y="0" width="${W-pl-pr}" height="${H}" fill="transparent"/>`;

  const leg = layers.map(L=>`<span><i style="background:${L.c}"></i>${esc(L.label)}</span>`).join("")
    + (C?`<span><i class="dl"></i>${esc(M.hiLabel)}</span><span><i class="dl lo"></i>${esc(M.loLabel)}</span>`:"");
  const ctl = (M?`<label><input type="checkbox" class="wc-cone" ${P.cone?"checked":""}>${esc(M.coneLabel)}</label>`:"")
    + (opt.defl?`<div class="seg wc-r"><button type="button" data-r="1" class="${P.real?"on":""}">Today's $</button><button type="button" data-r="0" class="${P.real?"":"on"}">Future $</button></div>`:"");
  host.innerHTML = `<div class="wc-ctl">${ctl}</div><div class="wc-leg">${leg}</div>`
    + `<div class="wc-plot"><svg width="${W}" height="${H+mkLanes*13}" viewBox="0 ${-mkLanes*13} ${W} ${H+mkLanes*13}" role="img" aria-label="${esc(opt.label||"Projected wealth")}">${g}</svg>${narrow?"":'<div class="wc-tip" aria-live="polite"></div>'}</div>${narrow?'<div class="wc-tip wc-pin" aria-live="polite"></div>':""}`;

  const q=s=>host.querySelector(s);
  const cb=q(".wc-cone"); if(cb) cb.onchange=()=>{ store(WC_KEY, Object.assign(wcPrefs(), {cone:cb.checked})); wcDraw(host); };
  host.querySelectorAll(".wc-r button").forEach(b=>b.onclick=()=>{ store(WC_KEY, Object.assign(wcPrefs(), {real:b.dataset.r==="1"})); wcDraw(host); });

  const plot=q(".wc-plot"), svg=q("svg"), tip=q(".wc-tip"), hv=q(".hv");
  const show = i => {
    const p=pts[i], x=X(p.r.age);
    hv.style.display=""; hv.querySelector("line").setAttribute("x1",x); hv.querySelector("line").setAttribute("x2",x);
    const c=hv.querySelector("circle"); c.setAttribute("cx",x); c.setAttribute("cy",Y(p.tot));
    const lines = layers.map((L,j)=>`<div class="r"><span><i style="background:${L.c}"></i>${esc(L.label)}</span><b>${fmt$(p.st[j][1]-p.st[j][0])}</b></div>`).join("")
      + (C?`<div class="r cn" style="margin-top:4px"><span>${esc(M.hiLabel)}</span><b>${fmt$(p.up)}</b></div><div class="r cn"><span>${esc(M.loLabel)}</span><b>${fmt$(p.dn)}</b></div>`:"");
    tip.innerHTML=`<div class="hd"><span>Age ${p.r.age} (${p.r.y})</span><em>${esc(wcStage(p.r))}</em></div>${lines}`
      +`<div class="r tot"><span>${M?"Median":"Total"} (${P.real&&opt.defl?"today's $":"future $"})</span><b>${fmt$(p.tot)}</b></div>`;
    tip.classList.add("on"); host.__wcAt=p.r.y;
    if(narrow) return;                 /* on a phone the card sits under the chart, clear of the finger */
    /* keep the card inside the chart, on the far side of the line from the finger */
    const sc=plot.clientWidth/W, px=x*sc, tw=tip.offsetWidth;
    let left = px > plot.clientWidth/2 ? px-tw-14 : px+14;
    left=Math.max(0, Math.min(plot.clientWidth-tw, left));
    tip.style.left=left+"px";
  };
  const hide = () => { if(narrow) return; hv.style.display="none"; tip.classList.remove("on"); };
  const at = e => { const b=svg.getBoundingClientRect(), x=(e.clientX-b.left)*W/b.width;
    const a=a0+(x-pl)/(W-pl-pr)*(a1-a0); let best=0; pts.forEach((p,i)=>{ if(Math.abs(p.r.age-a)<Math.abs(pts[best].r.age-a)) best=i; }); return best; };
  svg.addEventListener("pointerdown", e=>show(at(e)));
  svg.addEventListener("pointermove", e=>{ if(e.pointerType==="mouse" || e.buttons) show(at(e)); });
  svg.addEventListener("pointerleave", e=>{ if(e.pointerType==="mouse") hide(); });
  if(narrow){ /* the phone always shows one year: the one last tapped, else the last year flying, else the end */
    const fly=(opt.marks||[]).find(m=>/flying/.test(m.label)), want=host.__wcAt || (fly ? rows[0].y+fly.age-a0 : 0);
    let i=pts.findIndex(p=>p.r.y===want); if(i<0) i=pts.length-1; show(i);
  }
  if(!host.__wcDoc){ host.__wcDoc=true;
    document.addEventListener("pointerdown", e=>{ if(!host.contains(e.target) && !host.querySelector(".wc-pin")){ const h=host.querySelector(".hv"), t=host.querySelector(".wc-tip"); if(h) h.style.display="none"; if(t) t.classList.remove("on"); } }); }
}
function registerSW(){
  if("serviceWorker" in navigator && location.protocol==="https:") navigator.serviceWorker.register("sw.js").catch(()=>{});
}
