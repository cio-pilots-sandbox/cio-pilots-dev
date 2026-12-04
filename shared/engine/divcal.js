/* ===================== DIVCAL ENGINE — Dividends tab, fed by CIO Sheet divCalendar ===================== */
/* Top-level names are var, not const/let: the PWA calls draw() → renderHome() before this block runs. */
var DIVCAL_KEY = "cio.public.divcal.v1";
var DC_FIRST_YEAR = 2026;
var DC_MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var DC_SERIES = [                        /* colors live in CSS (--dc-*), validated light and dark */
  {k:"taxable",   label:"Taxable",    color:"var(--dc-tax)"},
  {k:"utma",      label:"Custodial (kids)",        color:"var(--dc-utma)"},
  {k:"sheltered", label:"IRA / 401(k)",       color:"var(--dc-shel)"}
];
var DIVCAL = null;
var DC_TODAY = null;                       /* test hook; PWA leaves it null */

var dc$ = n => (n<0?"−":"") + "$" + Math.round(Math.abs(n)).toLocaleString("en-US");
var dcNum = v => { const n = +String(v??"").replace(/[$,\s]/g,""); return isFinite(n) ? n : 0; };

/* Pay-month text from the sheet ("Mar Jun Sep Dec", "Monthly", "Jun Dec") → [3,6,9,12]. */
function dcMonths(v){
  if(Array.isArray(v)) return v.map(Number).filter(m=>m>=1&&m<=12);
  const s = String(v||"").trim();
  if(/^monthly$/i.test(s)) return [1,2,3,4,5,6,7,8,9,10,11,12];
  return s.split(/[\s,\/]+/).map(w=>DC_MON.findIndex(m=>m.toLowerCase()===w.slice(0,3).toLowerCase())+1).filter(m=>m>0);
}
/* Normalise whatever arrives (full API response or just the block) into the engine's shape. */
function dcNormalise(raw){
  const d = raw && raw.divCalendar ? raw.divCalendar : raw;
  if(!d || !Array.isArray(d.payers)) return null;
  const payers = d.payers.map(p=>{
    const months = dcMonths(p.months);
    return {t:String(p.t||p.ticker||"").toUpperCase(), name:p.name||"", type:p.type||"", tax:p.tax||"",
      pays: +p.pays || months.length, months, day:p.day||"", sh:dcNum(p.sh), rate:dcNum(p.rate),
      annual:dcNum(p.annual), taxable:dcNum(p.taxable), utma:dcNum(p.utma), sheltered:dcNum(p.sheltered)};
  }).filter(p=>p.t);
  const receipts = (d.receipts||[]).map(r=>({date:String(r.date||"").slice(0,10), acct:r.acct||"", t:String(r.t||"").toUpperCase(), amt:dcNum(r.amt), reinv:r.reinv||""}))
    .filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.amt);
  return {version:d.version||1, asOf:d.asOf||raw.asOf||"", start:d.start||"", check:dcNum(d.check), missing:d.missing||"", payers, receipts};
}
function dcYear(){
  const now = DC_TODAY || new Date();
  return Math.max(DC_FIRST_YEAR, now.getFullYear());
}
/* Tax character buckets for the taxable sleeve */
function dcBucket(tax){
  const s = String(tax).toLowerCase();
  if(/return of capital|k-1/.test(s)) return "roc";
  if(/tax-exempt|muni/.test(s)) return "muni";
  if(/ordinary/.test(s)) return "ord";
  return "qual";
}
/* Calendar-year projection. Every payer's annual dollars are split evenly over its pay months, so
   the year total equals the sum of annual dollars whatever month the sheet's rolling window starts. */
function dcProject(dc, year){
  const months = DC_MON.map((m,i)=>({i, label:m+" "+year, total:0, taxable:0, utma:0, sheltered:0, rows:[], actual:0, nAct:0}));
  for(const p of dc.payers){
    if(!p.annual || !p.months.length) continue;
    const n = p.months.length;
    for(const m of p.months){
      const M = months[m-1];
      const row = {t:p.t, name:p.name, tax:p.tax, day:p.day, amt:p.annual/n, taxable:p.taxable/n, utma:p.utma/n, sheltered:p.sheltered/n};
      M.rows.push(row);
      M.total += row.amt; M.taxable += row.taxable; M.utma += row.utma; M.sheltered += row.sheltered;
    }
  }
  months.forEach(M=>M.rows.sort((a,b)=>b.amt-a.amt));
  for(const r of dc.receipts){
    const y = +r.date.slice(0,4), m = +r.date.slice(5,7);
    if(y===year){ months[m-1].actual += r.amt; months[m-1].nAct++; }
  }
  const tot = k => months.reduce((s,M)=>s+M[k],0);
  const char = {qual:0, ord:0, muni:0, roc:0};
  dc.payers.forEach(p=>{ char[dcBucket(p.tax)] += p.taxable; });
  return {year, months, total:tot("total"), taxable:tot("taxable"), utma:tot("utma"), sheltered:tot("sheltered"), actual:tot("actual"), char};
}

function dcChartSVG(P, width){
  const W=Math.max(300, Math.round(width||720)), H=W<500?200:220, fs=W<500?12:10.5, padL=44, padR=8, padT=10, padB=24;
  const max = Math.max(1, ...P.months.map(M=>M.total));
  const step = max>20000 ? 10000 : max>8000 ? 5000 : 2000;
  const top = Math.ceil(max/step)*step;
  const cw = (W-padL-padR)/12, bw = Math.min(34, cw*0.62);
  const y = v => padT + (H-padT-padB)*(1 - v/top);
  let g = "";
  for(let v=0; v<=top; v+=step){
    g += `<line x1="${padL}" x2="${W-padR}" y1="${y(v)}" y2="${y(v)}" class="${v?'dc-grid':'dc-base'}"/>`
       + `<text x="${padL-6}" y="${y(v)+4}" text-anchor="end" font-size="${fs}" class="dc-ax">${v? "$"+(v/1000)+"k" : "0"}</text>`;
  }
  P.months.forEach((M,i)=>{
    const x = padL + cw*i + (cw-bw)/2;
    let base = 0, segs = [];
    DC_SERIES.forEach(S=>{ const v=M[S.k]; if(v>0.5) segs.push({S,v,b0:base}); base+=v; });
    segs.forEach((s,j)=>{
      const y1 = y(s.b0+s.v), y0 = y(s.b0);
      const h = Math.max(0, y0-y1 - (j? 2:0));          /* 2px surface gap between stacked fills */
      const isTop = j===segs.length-1, r = isTop ? Math.min(4,h) : 0;
      const yTop = y1, yBot = y1+h;
      g += isTop
        ? `<path d="M${x},${yBot} V${yTop+r} Q${x},${yTop} ${x+r},${yTop} H${x+bw-r} Q${x+bw},${yTop} ${x+bw},${yTop+r} V${yBot} Z" style="fill:${s.S.color}"/>`
        : `<rect x="${x}" y="${yTop}" width="${bw}" height="${h}" style="fill:${s.S.color}"/>`;
    });
    g += `<text x="${x+bw/2}" y="${H-7}" text-anchor="middle" font-size="${fs}" class="dc-ax">${W<420?DC_MON[i].charAt(0):DC_MON[i]}</text>`;
    g += `<rect class="hit" data-i="${i}" x="${padL+cw*i}" y="${padT}" width="${cw}" height="${H-padT-padB}" fill="transparent"/>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Projected dividends by month, ${P.year}, stacked by account type">${g}</svg>`;
}

function renderDivCal(){
  const host = document.getElementById("divcal"); if(!host) return;
  const dc = DIVCAL;
  if(!dc){
    document.getElementById("dcLede").textContent = "No dividend data on this phone yet — tap Refresh to pull your CIO Sheet.";
    return;
  }
  const P = dcProject(dc, dcYear());
  const big = P.months.reduce((a,b)=>b.total>a.total?b:a);
  const small = P.months.reduce((a,b)=>b.total<a.total?b:a);
  const realYear = (DC_TODAY||new Date()).getFullYear();
  document.getElementById("dcTitle").textContent = `Dividends — ${P.year}`;
  document.getElementById("dcLede").textContent =
    `Expected cash distributions for calendar ${P.year} from today's holdings, at the rates on the Div Rates tab, including money-market yield and partnership distributions.` +
    (realYear < DC_FIRST_YEAR ? ` The tab starts in ${DC_FIRST_YEAR}; it moves to each new year on 1 January.` : "") +
    ` Year-end capital-gain distributions are not included.`;

  const taxable = P.taxable;
  const recvd = P.actual;
  document.getElementById("dcStats").innerHTML = [
    `<div class="hero"><b>${dc$(P.total)}</b><span>Expected ${P.year}, all accounts</span></div>`,
    `<div><b>${dc$(P.total/12)}</b><span>Average per month</span></div>`,
    `<div><b>${dc$(taxable)}</b><span>Taxable accounts</span></div>`,
    `<div><b>${dc$(P.utma)}</b><span>Custodial (UTMA/UGMA)</span></div>`,
    `<div><b>${dc$(P.sheltered)}</b><span>IRA / 401(k)</span></div>`,
    `<div><b>${dc$(big.total)}</b><span>Largest month (${big.label.slice(0,3)})</span></div>`,
    `<div><b>${dc$(small.total)}</b><span>Smallest month (${small.label.slice(0,3)})</span></div>`,
    `<div><b>${recvd? dc$(recvd) : "—"}</b><span>Received ${P.year} (receipt log)</span></div>`
  ].join("");

  const ch = [["qual","Qualified"],["ord","Ordinary"],["muni","Federal tax-exempt"],["roc","Return of capital (MLP / K-1)"]];
  const cmax = Math.max(1, ...ch.map(c=>P.char[c[0]]));
  document.getElementById("dcChar").innerHTML = ch.map(([k,l])=>
    `<span>${l}</span><div class="dc-track"><div class="dc-fill" style="width:${(P.char[k]/cmax*100).toFixed(1)}%"></div></div><span style="text-align:right">${dc$(P.char[k])}</span>`
  ).join("") + `<span class="mute" style="grid-column:1/-1;font-size:11.5px">Ordinary includes money-market yield. MLP distributions are return of capital against outside basis until the K-1 says otherwise.</span>`;

  document.getElementById("dcChartH").textContent = `By month, ${P.year}`;
  document.getElementById("dcLegend").innerHTML = DC_SERIES.map(S=>`<span><i style="background:${S.color}"></i>${S.label}</span>`).join("");
  const chart = document.getElementById("dcChart");
  chart.innerHTML = dcChartSVG(P, chart.clientWidth) + `<div class="dc-tip" id="dcTip"></div>`;
  const tip = document.getElementById("dcTip");
  chart.querySelectorAll("rect.hit").forEach(r=>{
    const show = ev=>{
      const M = P.months[+r.dataset.i];
      tip.innerHTML = `<b>${M.label}</b> · ${dc$(M.total)}<br>` + DC_SERIES.filter(S=>M[S.k]>0.5).map(S=>`<i style="background:${S.color}"></i>${S.label} ${dc$(M[S.k])}`).join("<br>")
        + `<br><span class="mute">${M.rows.length} payers</span>`;
      tip.style.display = "block";
      const box = chart.getBoundingClientRect(), rb = r.getBoundingClientRect();
      let left = rb.left - box.left + rb.width/2 - tip.offsetWidth/2;
      left = Math.max(0, Math.min(left, box.width - tip.offsetWidth));
      tip.style.left = left+"px"; tip.style.top = "0px";
    };
    r.addEventListener("mouseenter", show);
    r.addEventListener("click", show);
    r.addEventListener("mouseleave", ()=>{ tip.style.display="none"; });
  });

  /* Month-by-month table with expandable payer rows */
  let cum = 0, html = `<thead><tr><th>Month</th><th>Total</th><th class="hide-sm">Taxable</th><th class="hide-sm">UTMA</th><th class="hide-sm">IRA/401k</th><th class="hide-sm">Cumulative</th><th>Received</th><th>Variance</th></tr></thead><tbody>`;
  P.months.forEach((M,i)=>{
    cum += M.total;
    const has = M.nAct>0, v = M.actual - M.total;
    html += `<tr class="mo" data-i="${i}" tabindex="0" aria-expanded="false"><td>${M.label}</td><td>${dc$(M.total)}</td><td class="hide-sm">${dc$(M.taxable)}</td><td class="hide-sm">${M.utma>0.5?dc$(M.utma):"–"}</td><td class="hide-sm">${M.sheltered>0.5?dc$(M.sheltered):"–"}</td><td class="hide-sm">${dc$(cum)}</td><td>${has?dc$(M.actual):"–"}</td><td class="${has?(v<0?"neg":"pos"):""}">${has?dc$(v):"–"}</td></tr>`;
    M.rows.forEach(r=>{
      html += `<tr class="kid" data-p="${i}" hidden><td>${r.t} <span class="mute hide-sm">· ${r.day}</span></td><td>${dc$(r.amt)}</td><td class="hide-sm">${r.taxable>0.5?dc$(r.taxable):"–"}</td><td class="hide-sm">${r.utma>0.5?dc$(r.utma):"–"}</td><td class="hide-sm">${r.sheltered>0.5?dc$(r.sheltered):"–"}</td><td class="tc hide-sm" colspan="3">${r.tax}</td><td class="sm-only"></td><td class="sm-only"></td></tr>`;
    });
  });
  html += `<tr class="tot"><td>${P.year}</td><td>${dc$(P.total)}</td><td class="hide-sm">${dc$(P.taxable)}</td><td class="hide-sm">${dc$(P.utma)}</td><td class="hide-sm">${dc$(P.sheltered)}</td><td class="hide-sm"></td><td>${P.actual?dc$(P.actual):"–"}</td><td></td></tr></tbody>`;
  const tbl = document.getElementById("dcMonths");
  tbl.innerHTML = html;
  const toggle = tr=>{
    const open = !tr.classList.contains("open");
    tr.classList.toggle("open", open); tr.setAttribute("aria-expanded", open);
    tbl.querySelectorAll(`tr.kid[data-p="${tr.dataset.i}"]`).forEach(k=>k.hidden=!open);
  };
  tbl.querySelectorAll("tr.mo").forEach(tr=>{
    tr.addEventListener("click", ()=>toggle(tr));
    tr.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); toggle(tr); } });
  });
  document.getElementById("dcMonthsSum").textContent = `12 months · ${dc$(P.total)}`;

  /* By-holding table */
  const live = dc.payers.filter(p=>p.annual>0).sort((a,b)=>b.annual-a.annual);
  document.getElementById("dcPayers").innerHTML =
    `<thead><tr><th>Holding</th><th class="hide-sm">Pays</th><th class="hide-sm">Shares</th><th class="hide-sm">$/sh</th><th>${P.year}</th><th>Share</th></tr></thead><tbody>` +
    live.map(p=>`<tr><td>${p.t} <span class="mute hide-sm">${p.name}</span></td><td class="hide-sm">${p.months.length===12?"Monthly":p.months.map(m=>DC_MON[m-1]).join(" ")}</td><td class="hide-sm">${p.sh?p.sh.toLocaleString():"–"}</td><td class="hide-sm">${p.rate?"$"+p.rate.toFixed(2):"yield"}</td><td>${dc$(p.annual)}</td><td>${(p.annual/P.total*100).toFixed(1)}%</td></tr>`).join("") +
    `<tr class="tot"><td>${live.length} payers</td><td class="hide-sm"></td><td class="hide-sm"></td><td class="hide-sm"></td><td>${dc$(P.total)}</td><td>100%</td></tr></tbody>`;
  document.getElementById("dcPayersSum").textContent = `${live.length} payers`;

  /* Flags: sheet self-checks and holdings with shares but no rate */
  const flags = [];
  if(Math.abs(dc.check) >= 1) flags.push(`<div class="f">Dividend calendar is ${dc$(dc.check)} off the Portfolio tab dividends. A holding was added or removed; check the Div Rates tab.</div>`);
  if(dc.missing && !/^none$/i.test(dc.missing)) flags.push(`<div class="f">Paying holdings missing from the calendar: ${dc.missing}.</div>`);
  const norate = dc.payers.filter(p=>p.sh>0 && !p.annual);
  if(norate.length) flags.push(`<div class="f minor">${norate.map(p=>p.t).join(", ")} ${norate.length>1?"have":"has"} shares but a zero rate on the Div Rates tab, so ${norate.length>1?"they add":"it adds"} nothing here.</div>`);
  if(!flags.length) flags.push(`<div class="f ok">Calendar ties to the Portfolio tab and every paying holding is on it.</div>`);
  document.getElementById("dcFlags").innerHTML = flags.join("");
  document.getElementById("dcProv").textContent = `Source: CIO Sheet, Div Rates and Portfolio tabs${dc.asOf?`, holdings as of ${dc.asOf}`:""}. Holdings and rates are held flat through ${P.year}; the projection changes only when the sheet is pulled.`;
}

var dcRZ; window.addEventListener("resize", ()=>{ clearTimeout(dcRZ); dcRZ=setTimeout(renderDivCal,150); });

/* cio-slim Home card. Returns "" when no data, so Home never shows a broken card. */
function dcHomeCard(){
  if(!DIVCAL) return `<button type="button" class="jump" data-go="div"><span>Dividends</span><b>Refresh</b><em>No dividend data yet</em></button>`;
  const P = dcProject(DIVCAL, dcYear());
  const big = P.months.reduce((a,b)=>b.total>a.total?b:a);
  return `<button type="button" class="jump" data-go="div"><span>Dividends, ${P.year}</span><b>${dc$(P.total)}</b><em>${dc$(P.total/12)} a month · biggest ${big.label.slice(0,3)} ${dc$(big.total)}</em></button>`;
}

/* PWA hook: call from pullReport() after the JSON parses. Missing block = keep what the phone already has. */
function takeDivCal(data){
  const dc = dcNormalise(data);
  if(!dc) return false;
  DIVCAL = dc;
  try{ localStorage.setItem(DIVCAL_KEY, JSON.stringify(dc)); }catch(e){}
  renderDivCal();
  if(typeof renderHome==="function"){ try{ renderHome(); }catch(e){} }
  return true;
}
function bootDivCal(){
  try{ DIVCAL = dcNormalise(JSON.parse(localStorage.getItem(DIVCAL_KEY)||"null")); }catch(e){ DIVCAL = null; }
  renderDivCal();
  if(DIVCAL && typeof renderHome==="function"){ try{ renderHome(); }catch(e){} }
}
/* ===================== DIVCAL ENGINE END ===================== */
