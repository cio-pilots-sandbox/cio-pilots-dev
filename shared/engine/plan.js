/* ===================== HOUSEHOLD PLAN =====================
   Everything a pilot types into the CIO Sheet arrives as one JSON document (see apps-script/Code.gs):
     profile, accounts, portfolio, income, dependents, goals, realEstate, unitedPay, divCalendar
   This file turns it into a household (HH), a book of holdings (BOOK), a year-by-year projection
   and the inputs the Monte Carlo needs. Levers (S) start from the profile and can be moved on the
   phone without touching the sheet. */

var DATA = null;          /* the last sheet pull (or the sample pilot) */
var HH = null;            /* household built from DATA.profile */
var BOOK = [];            /* holdings: {acct, t, sh, px, mv, cb, div, c, bucket, owner} */
var PROPERTY = [];        /* real estate: {name, owner, use, value, debt, rate, payment, payoff} */
var S = {};               /* live levers */
var PAY_OVER = {};        /* airline pay the pilot typed in, by year ({2026: 131000}); replaces the projection that year */
var EDU_OVER = {};        /* school years edited on the phone, by child (lower-cased name); see schoolFor() */
var NOW_YEAR = (typeof CIO_TODAY!=="undefined" && CIO_TODAY) ? CIO_TODAY.getFullYear() : new Date().getFullYear();

/* ---------- profile parsing ---------- */
var yes = v => /^(y|yes|true|1)$/i.test(String(v==null?"":v).trim());
var num = (v, d) => { if(v==null||v==="") return d; const n=+String(v).replace(/[$,%\s]/g,""); if(!isFinite(n)) return d; return /%/.test(String(v)) ? n/100 : n; };
var pct = (v, d) => { const n=num(v, null); if(n==null) return d; return n>1 ? n/100 : n; };
function statusCode(v){
  const s=String(v||"").toLowerCase();
  if(/joint|mfj/.test(s)) return "mfj";
  if(/head|hoh/.test(s)) return "hoh";
  if(/separ|mfs/.test(s)) return "mfs";
  return s ? "single" : "mfj";
}
function stateCode(v){
  const s=String(v||"").trim();
  if(STATES[s.toUpperCase()]) return s.toUpperCase();
  const hit=Object.keys(STATES).find(k=>STATES[k].n.toLowerCase()===s.toLowerCase() || s.toLowerCase().startsWith(STATES[k].n.toLowerCase()));
  return hit||"TX";
}
function dateOf(v){
  if(!v) return null;
  if(v instanceof Date) return v;
  const s=String(v).trim();
  let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(m) return new Date(+m[1],+m[2]-1,+m[3]);
  m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if(m) return new Date(+m[3]<100?2000+ +m[3]:+m[3],+m[1]-1,+m[2]);
  const d=new Date(s); return isNaN(d) ? null : d;
}
function buildHousehold(D){
  const p = (D&&D.profile)||{};
  const married = yes(p.spouse) || /joint|mfj/i.test(p.filingStatus||"");
  const by = num(p.birthYear, NOW_YEAR-45);
  const hh = {
    name: p.name||"You", spouseName: p.spouseName||"Spouse", married,
    birthYear: by, spouseBirthYear: married ? num(p.spouseBirthYear, by) : null,
    status: statusCode(p.filingStatus || (married?"MFJ":"Single")),
    state: stateCode(p.state), retireState: p.retireState ? stateCode(p.retireState) : null,
    retireStateYear: num(p.retireStateYear, null),
    lifeYou: num(p.lifeYou, 95), lifeSpouse: num(p.lifeSpouse, 95),
    ual: {
      seat: /^c/i.test(p.ualSeat||"") ? "CA" : "FO",
      fleet: p.ualFleet || "A319/A320",
      doh: dateOf(p.ualDoh) || new Date(NOW_YEAR-5,0,1),
      hours: num(p.ualHours, 85),
      upgradeYear: num(p.ualUpgradeYear, null),
      upgradeFleet: p.ualUpgradeFleet || null,
      /* seat after the change year: Captain unless the Profile says First Officer (a Captain moving to a
         widebody First Officer seat, say). Sheets without the question keep the old upgrade-to-Captain meaning. */
      changeSeat: /^f/i.test(String(p.ualChangeSeat||"")) ? "FO" : "CA",
      raise: pct(p.ualRaise, .025),
      lastYear: num(p.ualLastYear, by+UAL_MANDATORY_AGE),
      days: num(p.ualDays, 17),
      perDiemRate: num(p.ualPerDiemRate, UAL_PER_DIEM.rate),
      er: pct(p.er401k, .18)
    },
    k401: {pre: num(p.preTax401k, 0), roth: num(p.roth401k, 0), aft: num(p.afterTax401k, 0), erRoth: yes(p.erRoth)},
    mil: {on: yes(p.milRetired), monthly: num(p.milMonthly, 0), startAge: num(p.milStartAge, 0), sbp: yes(p.sbp), va: num(p.vaMonthly, 0)},
    ss: {you: num(p.ssYou, 0), claimYou: num(p.ssClaimYou, 67), spouse: num(p.ssSpouse, 0), claimSpouse: num(p.ssClaimSpouse, 67)},
    itemized: {propertyTax: num(p.propertyTax, 0), mortgageInt: num(p.mortgageInt, 0), charity: num(p.charity, 0)},
    localRate: p.localRate==null||p.localRate==="" ? null : pct(p.localRate, null),
    health: num(p.healthPre65, 3000),
    legacy: num(p.legacyGoal, 0),
    policy: p.riskPolicy || "Moderate"
  };
  hh.kids = ((D&&D.dependents)||[]).filter(k=>k&&k.name).map(k=>({
    name:String(k.name), birthYear:num(k.birthYear, NOW_YEAR-10), c529:num(k.c529,0), bal529:num(k.bal529,0), balUtma:num(k.balUtma,0),
    k12:num(k.k12Tuition,0), k12Start:num(k.k12Start,null), k12End:num(k.k12End,null),
    college:num(k.collegeCost,0), collegeStart:num(k.collegeStart, num(k.birthYear,NOW_YEAR-10)+18), collegeYears:num(k.collegeYears,4)}));
  hh.income = ((D&&D.income)||[]).filter(r=>r&&r.type&&num(r.amount,0)).map(r=>({
    name:r.name||r.type, owner:r.owner||"You", type:String(r.type), amount:num(r.amount,0),
    start:num(r.start, NOW_YEAR), end:num(r.end, 2100), growth:pct(r.growth, 0)}));
  hh.goals = ((D&&D.goals)||[]).filter(g=>g&&num(g.amount,0)).map(g=>({
    name:g.name||"Goal", year:num(g.year, NOW_YEAR+1), amount:num(g.amount,0), src:/529/.test(g.source||"")?"529":/cash/i.test(g.source||"")?"cash":"portfolio",
    kid:g.kid||"", years:Math.max(1,num(g.years,1)), inflate: g.inflate==null||g.inflate==="" ? true : yes(g.inflate)}));
  hh.planEnd = Math.max(by+hh.lifeYou, married ? hh.spouseBirthYear+hh.lifeSpouse : 0);
  return hh;
}
function leversFrom(D, hh){
  const p=(D&&D.profile)||{};
  return {
    year: NOW_YEAR, horizon: Math.min(hh.planEnd, num(p.horizonYear, NOW_YEAR+10)),
    lastFly: hh.ual.lastYear, days: hh.ual.days, upgradeYear: hasUalChange(hh.ual) && hh.ual.upgradeYear ? hh.ual.upgradeYear : 9999,
    changeSeat: hh.ual.changeSeat, changeFleet: hh.ual.upgradeFleet || hh.ual.fleet,
    spend: num(p.spending, 150000), cashFloor: num(p.cashFloor, 50000),
    infl: pct(p.inflation, .025), cola: pct(p.cola, .025), eqRet: pct(p.equityReturn, .07),
    cashY: pct(p.cashYield, .035), raise: hh.ual.raise,
    /* 529s: blank Profile rows mean the stock return plus 1% of dividends (529s for young children sit mostly in
       stock funds) and college costs that rise with inflation. */
    ret529: pct(p.return529, pct(p.equityReturn, .07)+.01), collegeOver: pct(p.collegeOverInflation, 0),
    state: hh.state, retireState: hh.retireState||hh.state, retireStateYear: hh.retireStateYear||hh.ual.lastYear+1,
    pre401: hh.k401.pre, roth401: hh.k401.roth, aft401: hh.k401.aft, turnover: .03, vaExtend: 0
  };
}

/* ---------- accounts and holdings ---------- */
var ACCT_TYPES = {
  "Taxable brokerage":"taxable", "Joint taxable":"taxable", "Crypto":"taxable",
  "Traditional IRA":"pretax", "Rollover IRA":"pretax", "401(k) pre-tax":"pretax", "TSP traditional":"pretax", "SEP / SIMPLE IRA":"pretax", "403(b) / 457(b)":"pretax",
  "Roth IRA":"roth", "Roth 401(k)":"roth", "TSP Roth":"roth", "401(k) after-tax":"roth",
  "HSA":"hsa", "529":"edu", "UTMA / UGMA":"kid", "Cash / bank":"cash", "Private / other":"other"
};
function acctBucket(code){
  const a = ((DATA&&DATA.accounts)||[]).find(x=>String(x.code||"").toUpperCase()===String(code||"").toUpperCase());
  if(!a) return {bucket:"taxable", owner:"", include:true, name:code, type:"Taxable brokerage"};
  return {bucket: ACCT_TYPES[a.type]||"taxable", owner:a.owner||"", include: a.include==null||a.include===""||yes(a.include), name:a.name||a.code, type:a.type};
}
/* Asset classes the allocation and the Monte Carlo use. */
var CLASSES = ["US","USBond","Intl","IntlBond","PTP","Cash","PE","Crypto"];
var CLASS_LABEL = {US:"U.S. equity",USBond:"U.S. bonds",Intl:"International equity",IntlBond:"International bonds",PTP:"MLP / PTP",Cash:"Cash",PE:"Private",Crypto:"Crypto"};
var TICK_CLASS = {
  VXUS:"Intl",VEA:"Intl",VWO:"Intl",IEFA:"Intl",IXUS:"Intl",EFA:"Intl",SCHF:"Intl",VTIAX:"Intl",FTIHX:"Intl",VEU:"Intl",SPDW:"Intl",IEMG:"Intl",
  BND:"USBond",AGG:"USBond",VGIT:"USBond",VGSH:"USBond",VGLT:"USBond",SCHZ:"USBond",BSV:"USBond",BIV:"USBond",TLT:"USBond",IEF:"USBond",SHY:"USBond",SGOV:"Cash",BIL:"Cash",
  VTEB:"USBond",MUB:"USBond",VCRM:"USBond",TFI:"USBond",SUB:"USBond",SHM:"USBond",VWIUX:"USBond",VWITX:"USBond",VWLUX:"USBond",VTIP:"USBond",TIP:"USBond",SCHP:"USBond",G:"USBond",
  BNDX:"IntlBond",IAGG:"IntlBond",
  ET:"PTP",EPD:"PTP",MPLX:"PTP",PAA:"PTP",WES:"PTP",AMLP:"PTP",
  VMFXX:"Cash",VUSXX:"Cash",SPAXX:"Cash",SWVXX:"Cash",FDRXX:"Cash",SNOXX:"Cash",CASH:"Cash",
  IBIT:"Crypto",FBTC:"Crypto",BTC:"Crypto",ETH:"Crypto",GBTC:"Crypto",ETHA:"Crypto"
};
/* Municipal bond funds: interest is free of federal tax. Every one is a U.S. bond for the allocation. */
var MUNI = new Set(["VTEB","MUB","VCRM","TFI","SUB","SHM","VWIUX","VWITX","VWLUX","VWALX","FMB","HYD","HYMB","SCMB","MUNI","JMUB","FMHI","NEAR"]);
MUNI.forEach(t=>{ if(!TICK_CLASS[t]) TICK_CLASS[t]="USBond"; });
/* The Portfolio tab's "Asset class" can say "Municipal bonds" (a national fund or another state's bonds) or
   "Municipal bonds (my state)" (bonds of the state you live in). Both are U.S. bonds for the allocation; the
   label also marks the holding as tax-exempt interest, and the second as in-state for the state return. */
function muniOf(t, label){
  const l=String(label||"").toLowerCase();
  if(/^municipal/.test(l)) return {muni:true, inState:/my state|in-state|in state/.test(l)};
  return {muni: MUNI.has(String(t||"").toUpperCase()) && !(l && !/bond/.test(l)), inState:false};
}
function classOf(t, override){
  if(override && CLASSES.includes(override)) return override;
  const map = {"us equity":"US","u.s. equity":"US","international equity":"Intl","us bonds":"USBond","u.s. bonds":"USBond","international bonds":"IntlBond","cash":"Cash","mlp / ptp":"PTP","private":"PE","crypto":"Crypto",
               "municipal bonds":"USBond","municipal bonds (my state)":"USBond"};
  if(override && map[String(override).toLowerCase()]) return map[String(override).toLowerCase()];
  return TICK_CLASS[String(t||"").toUpperCase()] || "US";
}
function buildBook(D){
  const rows = (D&&D.portfolio)||[];
  return rows.map(r=>{
    const t=String(r.ticker||r.t||"").toUpperCase().trim(), acct=String(r.account||r.acct||"").trim();
    if(!t) return null;
    const sh=num(r.shares,0), px=num(r.price,0);
    let mv=num(r.mv, sh*px); if(!mv && sh && px) mv=sh*px;
    const A=acctBucket(acct);
    const c = A.bucket==="cash" ? "Cash" : classOf(t, r.assetClass);
    const M = c==="USBond" ? muniOf(t, r.assetClass) : {muni:false, inState:false};
    return {acct, t, sh, px, mv, cb:num(r.cost, mv), div:num(r.div,0), c, bucket:A.bucket, owner:A.owner, include:A.include, muni:M.muni, muniIn:M.inState};
  }).filter(r=>r && r.mv>0);
}
var sum = (a,f) => a.reduce((s,x)=>s+(f?f(x):x),0);

/* A seat or fleet change on the Profile: upgrading to Captain, moving to First Officer, or changing fleet. */
function hasUalChange(u){
  if(!u) return false;
  return u.changeSeat!==u.seat || !!(u.upgradeFleet && u.upgradeFleet!==u.fleet);
}
/* The change-year slider's name, from the seat and fleet after the change as the levers have them now. */
function ualChangeLabel(){
  const u=HH.ual, cs=(S&&S.changeSeat)||u.changeSeat, cf=(S&&S.changeFleet)||u.upgradeFleet||u.fleet;
  if(u.seat==="FO" && cs==="CA") return "Captain upgrade year";
  if(u.seat==="CA" && cs==="FO") return "Move to First Officer year";
  return cf!==u.fleet ? "Fleet change year" : "Seat or fleet change year";
}
/* Stay or go shows the change-year slider to every First Officer and to anyone with a change. */
function ualChangeLever(){
  const u=HH.ual, cs=(S&&S.changeSeat)||u.changeSeat, cf=(S&&S.changeFleet)||u.upgradeFleet||u.fleet;
  return (u.seat==="FO" || cs!==u.seat || cf!==u.fleet) ? ualChangeLabel() : null;
}

/* ---------- attribution: what moved the book between two pulls ---------- */
/* Set against set, keyed by account + ticker, as in the CIO Workstation. Price effect holds share counts at their
   earlier level: what the market did to what was already owned. Trade effect is share counts changing (buys, sells,
   transfers, new money, a position arriving or leaving), a flow rather than performance. The two add exactly to the
   change in the book. The price return "names held throughout" leaves cash out, so spending cash isn't a loss. */
function bookAttribution(prev, now){
  const key=r=>String(r.acct).toUpperCase()+"|"+String(r.t).toUpperCase();
  const P=new Map((prev||[]).map(r=>[key(r),r])), N=new Map((now||[]).map(r=>[key(r),r]));
  const rows=[];
  for(const [k,r] of N){
    const p=P.get(k), px0=p?p.px:r.px, sh0=p?p.sh:0, sh1=r.sh;
    rows.push({t:r.t, acct:r.acct, c:r.c, held:!!p, gone:false, sh0, sh1, px0, px1:r.px,
      price:sh0*(r.px-px0), trade:(sh1-sh0)*r.px, mv0:sh0*px0, mv1:sh1*r.px});
  }
  for(const [k,p] of P) if(!N.has(k))
    rows.push({t:p.t, acct:p.acct, c:p.c, held:false, gone:true, sh0:p.sh, sh1:0, px0:p.px, px1:null,
      price:0, trade:-p.sh*p.px, mv0:p.sh*p.px, mv1:0});
  const eq=rows.filter(x=>x.c!=="Cash" && x.held);
  const e0=sum(eq,x=>x.sh0*x.px0), e1=sum(eq,x=>x.sh0*x.px1);
  return {rows, t0:sum(rows,x=>x.mv0), t1:sum(rows,x=>x.mv1),
    price:sum(rows,x=>x.price), trade:sum(rows,x=>x.trade), exCash:e0?e1/e0-1:null,
    added:rows.filter(x=>!x.held&&!x.gone), sold:rows.filter(x=>x.gone)};
}

/* ---------- real estate and net worth ---------- */
/* One row per property from the sheet's Real Estate tab. The monthly mortgage payment is already part of
   household spending on the Profile tab, so it is shown here but never added to the plan's outflows. */
function buildRealEstate(D){
  return ((D&&D.realEstate)||[]).map(r=>({
    name: String(r.name||"Property"), owner: r.owner||"", use: r.use||"Primary home",
    value: Math.max(0, num(r.value, 0)), debt: Math.max(0, num(r.mortgage, 0)),
    rate: pct(r.rate, 0), payment: num(r.payment, 0), payoff: num(r.payoff, null)
  })).filter(p=>p.value>0 || p.debt>0);
}
/* Home mortgage interest for the itemized deduction, year by year from the Real Estate tab. Each primary or
   second home's loan is run month by month from today's balance at its rate and payment; with no payment, the
   payment that clears it by the payoff year (or over 30 years) is used. Interest is deductible on up to $750,000 of
   loan ($375,000 married filing separately), so above that it is scaled by limit ÷ the year's average balance.
   Rentals and land are left out: their interest is a rental expense, not an itemized deduction. Loans taken before
   16 Dec 2017 keep a $1,000,000 limit, which this does not model. With no home on the tab, the Profile tab's
   "Mortgage interest a year" is used for every year. */
var MORTGAGE = null;      /* {y: {int, avg}} once PROPERTY has a home, else null */
var isHome = p => /primary|second|home/i.test(p.use||"");
function buildMortgage(){
  const homes = (PROPERTY||[]).filter(isHome);
  if(!homes.length) return null;
  const by = {};
  homes.forEach(p=>{
    let B = p.debt; if(!(B>0)) return;
    const i = (p.rate||0)/12;
    let pay = p.payment||0;
    if(!(pay>0)){
      const nm = p.payoff ? Math.max(1, (p.payoff-NOW_YEAR+1)*12) : 360;
      pay = i ? B*i/(1-Math.pow(1+i,-nm)) : B/nm;
    }
    pay = Math.max(pay, B*i);                       /* a payment below the interest is treated as interest-only */
    for(let y=NOW_YEAR; B>0.005 && y<=NOW_YEAR+60; y++){
      let int=0, bal=0;
      for(let m=0;m<12;m++){
        bal += B;
        const im = B*i; int += im;
        B = Math.max(0, B - (pay - im));
      }
      const o = by[y] = by[y]||{int:0, avg:0};
      o.int += int; o.avg += bal/12;
    }
  });
  return by;
}
function mortgageIntFor(y, status){
  if(!MORTGAGE) return (HH&&HH.itemized&&HH.itemized.mortgageInt)||0;
  const r = MORTGAGE[y]; if(!r || !(r.int>0)) return 0;
  const limit = (status||HH.status)==="mfs" ? 375000 : 750000;
  return r.int * Math.min(1, limit / r.avg);
}
function itemizedFor(y, status){ return Object.assign({}, HH.itemized, {mortgageInt: mortgageIntFor(y, status)}); }

/* Net worth today: every holding on the Portfolio tab (529s included, because the parent owns them)
   plus property at market value, less what is owed on it. Custodial (UTMA/UGMA) money belongs to the
   child, so it is left out. */
function netWorth(){
  const T=bookTotals(), P=PROPERTY||[];
  const invest=T.all-T.edu-T.kid, realEstate=sum(P,p=>p.value), mortgages=sum(P,p=>p.debt);
  return {invest, edu:T.edu, kid:T.kid, realEstate, mortgages, equity:realEstate-mortgages,
          net: invest+T.edu+realEstate-mortgages, property:P};
}
function bookTotals(){
  const inc = BOOK.filter(r=>r.include!==false);
  const by = b => sum(inc.filter(r=>r.bucket===b), r=>r.mv);
  const tx = inc.filter(r=>r.bucket==="taxable");
  return {
    taxable: by("taxable"), taxableCb: sum(tx, r=>r.cb), pretax: by("pretax"), roth: by("roth"), hsa: by("hsa"),
    cash: by("cash") + sum(tx.filter(r=>r.c==="Cash"), r=>r.mv), edu: by("edu"), kid: by("kid"), other: by("other"),
    investable: sum(inc.filter(r=>!["edu","kid"].includes(r.bucket)), r=>r.mv),
    all: sum(BOOK, r=>r.mv),
    divTaxable: sum(tx, r=>r.div), muniInc: sum(tx.filter(r=>r.muni), r=>r.div), muniInInc: sum(tx.filter(r=>r.muni&&r.muniIn), r=>r.div), ptpInc: sum(tx.filter(r=>r.c==="PTP"), r=>r.div),
    divAll: sum(inc, r=>r.div)
  };
}
function allocation(filter){
  const rows = BOOK.filter(r=>r.include!==false && !["edu","kid"].includes(r.bucket) && (!filter||filter(r)));
  const o={}; CLASSES.forEach(c=>o[c]=0);
  rows.forEach(r=>o[r.c]+=r.mv);
  const tot=sum(Object.values(o));
  return {mv:o, tot, w:Object.fromEntries(CLASSES.map(c=>[c, tot?o[c]/tot:0]))};
}
var POLICIES = {
  Conservative:{US:.35,USBond:.30,Intl:.10,IntlBond:.10,PTP:0,Cash:.15,PE:0,Crypto:0},
  Moderate:    {US:.50,USBond:.20,Intl:.15,IntlBond:.05,PTP:0,Cash:.10,PE:0,Crypto:0},
  Growth:      {US:.60,USBond:.10,Intl:.20,IntlBond:.03,PTP:.02,Cash:.05,PE:0,Crypto:0},
  Aggressive:  {US:.70,USBond:0,Intl:.25,IntlBond:0,PTP:.02,Cash:.03,PE:0,Crypto:0}
};

/* ---------- capital market assumptions (total return, volatility, correlation) ---------- */
var MCK = ["US","USBond","Intl","IntlBond","PTP","Cash","PE","Crypto"];
var MCVOL = {US:.16, USBond:.05, Intl:.175, IntlBond:.045, PTP:.26, Cash:.008, PE:.22, Crypto:.60};
var CORR = [
 /*            US   USBd  Intl IntlBd PTP  Cash  PE   Cry */
 /* US     */ [1.00,0.10,0.85,0.10,0.55,0.00,0.70,0.35],
 /* USBond */ [0.10,1.00,0.10,0.60,0.05,0.15,0.05,0.00],
 /* Intl   */ [0.85,0.10,1.00,0.20,0.50,0.00,0.60,0.30],
 /* IntlBd */ [0.10,0.60,0.20,1.00,0.05,0.15,0.05,0.00],
 /* PTP    */ [0.55,0.05,0.50,0.05,1.00,0.00,0.45,0.20],
 /* Cash   */ [0.00,0.15,0.00,0.15,0.00,1.00,0.00,0.00],
 /* PE     */ [0.70,0.05,0.60,0.05,0.45,0.00,1.00,0.30],
 /* Crypto */ [0.35,0.00,0.30,0.00,0.20,0.00,0.30,1.00]];
function expRet(k){
  if(k==="US") return S.eqRet+.015;
  if(k==="Intl") return S.eqRet+.008;
  if(k==="Cash") return S.cashY;
  return {USBond:.038, IntlBond:.037, PTP:.075, PE:.10, Crypto:.08}[k]||.05;
}
function portStats(w){
  let er=0, v=0;
  MCK.forEach((k,i)=>{ er+=(w[k]||0)*expRet(k); });
  for(let i=0;i<MCK.length;i++) for(let j=0;j<MCK.length;j++)
    v+=(w[MCK[i]]||0)*(w[MCK[j]]||0)*MCVOL[MCK[i]]*MCVOL[MCK[j]]*CORR[i][j];
  return {er, vol:Math.sqrt(Math.max(0,v))};
}

/* ---------- income streams ---------- */
var age = y => y-HH.birthYear;
var spouseAge = y => HH.married ? y-HH.spouseBirthYear : null;
var youAlive = y => y <= HH.birthYear+HH.lifeYou;
var spouseAlive = y => HH.married && y <= HH.spouseBirthYear+HH.lifeSpouse;
var colaIdx = y => Math.pow(1+S.cola, Math.max(0, y-NOW_YEAR));
var inflIdx = y => Math.pow(1+S.infl, Math.max(0, y-NOW_YEAR));
function unitedPay(y){
  if(!youAlive(y) || y > Math.min(S.lastFly, HH.birthYear+UAL_MANDATORY_AGE)) return {pay:0, perDiem:0, on:false};
  const p = Object.assign({}, HH.ual, {raise:S.raise, upgradeYear:S.upgradeYear && S.upgradeYear<9999 ? S.upgradeYear : null,
    changeSeat: S.changeSeat || HH.ual.changeSeat, upgradeFleet: S.changeFleet || HH.ual.upgradeFleet});
  const r = ualYearPay(y, p);
  const scale = y > NOW_YEAR && HH.ual.days>0 ? S.days/HH.ual.days : 1, proj = r.pay*scale;
  /* Per diem follows the days away the pay uses: the Profile's this year, the lever's after. A typed-in pay figure
     replaces only the pay, so per diem is still added on top of it. */
  const perDiem = ualPerDiem(y > NOW_YEAR ? S.days : HH.ual.days, HH.ual.perDiemRate);
  /* A figure the pilot typed in for a year they fly replaces the projection outright: no raise, no days scaling. */
  const o = payOverFor(y);
  if(o!=null) return Object.assign({}, r, {pay:o, proj, over:true, on:true, perDiem, daysAway:12*S.days});
  return Object.assign({}, r, {pay:proj, proj, over:false, on:r.pay>0, perDiem:r.pay>0?perDiem:0, daysAway:12*S.days});
}
function payOverFor(y){ const v=PAY_OVER && PAY_OVER[y]; return typeof v==="number" && isFinite(v) && v>=0 ? v : null; }
function ssFactor(a){
  const m=Math.round((a-67)*12);
  if(m>=0) return 1+Math.min(m,36)*(2/3)/100;
  const e=-m; return 1-(Math.min(e,36)*5/9+Math.max(0,e-36)*5/12)/100;
}
function ssAt(y){
  const k=colaIdx(y);
  const yA=HH.birthYear+HH.ss.claimYou, yS=HH.married?HH.spouseBirthYear+HH.ss.claimSpouse:9999;
  const you = youAlive(y)&&y>=yA ? HH.ss.you*12*ssFactor(HH.ss.claimYou)*k : 0;
  const sp = spouseAlive(y)&&y>=yS ? HH.ss.spouse*12*ssFactor(HH.ss.claimSpouse)*k : 0;
  if(HH.married && !youAlive(y) && spouseAlive(y)){
    const his = y>=yA||true ? HH.ss.you*12*ssFactor(Math.min(HH.ss.claimYou,70))*k : 0;
    return Math.max(sp, his);
  }
  return you+sp;
}
/* Military retired pay: COLA-indexed; a reservist's pay starts at the start age. SBP pays the
   spouse 55% after the retiree's death; without SBP it ends. VA compensation is tax-free and ends at death. */
function milAt(y){
  if(!HH.mil.on) return {pay:0, va:0};
  const a=age(y), k=colaIdx(y);
  const started = !HH.mil.startAge || a>=HH.mil.startAge;
  let pay=0, va=0;
  if(youAlive(y)){ pay = started ? HH.mil.monthly*12*k : 0; va = HH.mil.va*12*k; }
  else if(spouseAlive(y) && HH.mil.sbp) pay = .55*HH.mil.monthly*12*k;
  return {pay, va};
}
function otherIncome(y){
  const o={wages:0, se:0, pension:0, mil:0, va:0, ss:0, rental:0, taxable:0, taxFree:0};
  for(const r of HH.income){
    if(y<r.start||y>r.end) continue;
    const ownerAlive = /spouse/i.test(r.owner) ? spouseAlive(y) : youAlive(y);
    if(!ownerAlive) continue;
    const amt=r.amount*Math.pow(1+r.growth, Math.max(0,y-NOW_YEAR));
    const t=r.type.toLowerCase();
    if(/va disab/.test(t)) o.va+=amt;
    else if(/military/.test(t)) o.mil+=amt;
    else if(/social/.test(t)) o.ss+=amt;
    else if(/w-?2|wage|salary/.test(t)) o.wages+=amt;
    else if(/self/.test(t)) o.se+=amt;
    else if(/pension|annuit/.test(t)) o.pension+=amt;
    else if(/rent/.test(t)) o.rental+=amt;
    else if(/free|exempt/.test(t)) o.taxFree+=amt;
    else o.taxable+=amt;
  }
  return o;
}
/* §402(g) / §415(c) limits indexed with inflation, rounded as the Code rounds. */
function limits(y){
  const {P, k}=fedPlanFor(y, S.infl), a=age(y);
  const r=(v,inc)=>Math.floor(v*k/inc)*inc;
  return {g402:r(P.g402,500), c415:r(P.c415,1000), comp:r(P.comp,5000),
          catchUp: a>=60&&a<=63 ? r(P.catch60,500) : a>=50 ? r(P.catch50,500) : 0};
}
/* United's company contribution goes in first; what exceeds §415(c) or is paid on pay above the
   §401(a)(17) limit is paid in cash (taxable wages). Deferrals are trimmed to fit. */
function plan401(y, pay){
  const L=limits(y);
  if(!(pay>0)) return {pre:0, roth:0, aft:0, er:0, cu:0, mbca:0, L};
  const base=Math.min(pay, L.comp);
  const erWant=pay*HH.ual.er, er=Math.min(base*HH.ual.er, L.c415);
  const mbca=Math.max(0, erWant-er);
  const pre=Math.min(S.pre401, L.g402), roth=Math.min(S.roth401, L.g402-pre);
  const room=Math.max(0, L.c415-er-pre-roth);
  const aft=Math.min(S.aft401, room);
  return {pre, roth, aft, er, cu:L.catchUp, mbca, L};
}

/* ---------- the projection ---------- */
function stateFor(y){ return y>=S.retireStateYear ? S.retireState : S.state; }
/* Goals. The sheet's Goals tab seeds them; the phone can edit a copy (S.goals) without touching the sheet. */
function goalList(){ return Array.isArray(S.goals) ? S.goals : HH.goals; }
var K12_529_CAP = FED.k12_529;    /* per student per year, not indexed */
function goalAmt(g, y){ return g.amount*(g.inflate?inflIdx(y):1); }
/* Portfolio- and cash-funded goals in a year. 529 goals are handled per child by eduPlan(). */
function goalsIn(y){
  let port=0, cash=0;
  for(const g of goalList()){
    if(g.src==="529") continue;
    for(let i=0;i<g.years;i++) if(g.year+i===y){ if(g.src==="cash") cash+=goalAmt(g,y); else port+=goalAmt(g,y); }
  }
  return {port, cash};
}
/* Each child's 529, year by year: it grows at S.ret529, takes that year's contribution while the child is under 18,
   then pays K-12 tuition (at most $20,000 a year, the federal limit for K-12), college costs (today's dollars,
   grown at inflation plus S.collegeOver), and any
   529-funded goal for that child. Whatever the pot cannot pay comes from the portfolio. Each row's end is the pot
   left after that draw (after the year's growth and contribution), so a year's last row shows its ending balance. */
function kidPot(k){
  if(k.bal529>0) return k.bal529;
  return sum(BOOK.filter(r=>r.bucket==="edu" && String(r.owner||"").toLowerCase()===k.name.toLowerCase()), r=>r.mv);
}
/* A child's school years: {years:{2031:"K-12", 2037:"College", …}, k12, college, edited}. The sheet gives one K-12 span
   (K-12 start to end year) and one college span (start year and number of years); the Goals tab can add or remove any
   single year and change the yearly costs (today's dollars). An edit is kept in EDU_OVER[name] with the sheet's values
   it was made against (base); once the sheet's spans or costs for that child change, the sheet wins again. */
function schoolBase(k){ return [k.k12Start, k.k12End, k.k12, k.collegeStart, k.collegeYears, k.college].join("|"); }
function schoolFromSheet(k){
  const years={};
  if(k.k12Start) for(let y=k.k12Start; y<=(k.k12End||k.k12Start); y++) years[y]="K-12";
  for(let y=k.collegeStart; y<k.collegeStart+k.collegeYears; y++) years[y]="College";
  return {years, k12:k.k12, college:k.college, edited:false};
}
function schoolFor(k){
  const o=EDU_OVER && EDU_OVER[String(k.name).toLowerCase()];
  if(!o || o.base!==schoolBase(k) || !o.years) return schoolFromSheet(k);
  const years={};
  for(const y in o.years) if(o.years[y]==="K-12" || o.years[y]==="College") years[+y]=o.years[y];
  return {years, k12:num(o.k12, k.k12), college:num(o.college, k.college), edited:true};
}
function eduPlan(){
  const SCH=HH.kids.map(schoolFor);
  const kids=HH.kids.map(k=>({name:k.name, start:kidPot(k), pot:kidPot(k), rows:[], short:0, paid:0}));
  const byYear={};
  for(let y=NOW_YEAR; y<=HH.planEnd; y++){
    let yShort=0, yPaid=0, yContrib=0;
    HH.kids.forEach((k,i)=>{
      const K=kids[i];
      if(y>NOW_YEAR) K.pot*=1+S.ret529;
      const c = k.c529>0 && y-k.birthYear<18 ? k.c529 : 0;
      K.pot+=c; yContrib+=c;
      const calls=[];
      const sc=SCH[i], school=sc.years[y];
      if(school==="K-12" && sc.k12) calls.push({type:"K-12 tuition", want:sc.k12*inflIdx(y), cap:K12_529_CAP});
      if(school==="College" && sc.college) calls.push({type:"College", want:sc.college*Math.pow(1+S.infl+S.collegeOver, y-NOW_YEAR), cap:Infinity});
      for(const g of goalList()){
        if(g.src!=="529") continue;
        const who = g.kid || (HH.kids[0]||{}).name;
        if(String(who).toLowerCase()!==k.name.toLowerCase()) continue;
        for(let j=0;j<g.years;j++) if(g.year+j===y) calls.push({type:g.name, want:goalAmt(g,y), cap:Infinity});
      }
      for(const cl of calls){
        const from529=Math.min(cl.want, cl.cap, Math.max(0,K.pot));
        K.pot-=from529;
        const short=cl.want-from529;
        K.rows.push({y, type:cl.type, want:cl.want, from529, short, end:K.pot, cap:cl.cap!==Infinity && cl.want>cl.cap});
        K.short+=short; K.paid+=from529; yShort+=short; yPaid+=from529;
      }
    });
    byYear[y]={short:yShort, paid:yPaid, contrib:yContrib, pots:sum(kids,K=>K.pot)};
  }
  return {kids, byYear};
}
function project(over){
  const saveS=S; if(over) S=Object.assign({}, S, over);
  try{
    const T=bookTotals(), A=allocation(), st=portStats(S.weights||A.w);
    const txA=allocation(r=>r.bucket==="taxable"), txYield = T.taxable ? T.divTaxable/T.taxable : .015;
    /* taxable money-market and bank balances sit in the cash sleeve, the rest is the taxable book */
    const txCash=sum(BOOK.filter(r=>r.include!==false&&r.bucket==="taxable"&&r.c==="Cash"),r=>r.mv);
    let tx=Math.max(0, T.taxable-txCash), cb=Math.min(T.taxableCb-txCash, tx), pre=T.pretax, roth=T.roth+T.hsa, cash=T.cash, edu=T.edu;
    cb=Math.max(0, cb);
    const rows=[], EDU=eduPlan();
    for(let y=NOW_YEAR; y<=HH.planEnd; y++){
      if(!youAlive(y) && !spouseAlive(y)) break;
      const U=unitedPay(y), P=plan401(y, U.pay), M=milAt(y), O=otherIncome(y), ss=ssAt(y)+O.ss;
      const priceRet = st.er - txYield;
      /* taxable investment income from today's yield mix */
      const div = tx*txYield, muni = T.taxable? div*(T.muniInc/Math.max(1,T.divTaxable)) : 0, ptp = T.taxable? div*(T.ptpInc/Math.max(1,T.divTaxable)) : 0;
      /* in-state munis only count as in-state while you still live in the state they were bought for */
      const muniIn = T.taxable && stateFor(y)===HH.state ? div*(T.muniInInc/Math.max(1,T.divTaxable)) : 0;
      const qd=(div-muni-ptp)*.85, nonqd=(div-muni-ptp)*.15, interest=cash*S.cashY;
      /* RMDs */
      const rmdAge=FED.rmdAge(HH.birthYear), a=age(y);
      const rmd = a>=rmdAge && pre>0 ? pre/(ULT[Math.min(a,105)]||5) : 0;
      const turnoverGain = tx>0 ? tx*S.turnover*Math.max(0, 1-cb/tx) : 0;
      const status = HH.married && !youAlive(y) ? (y===HH.birthYear+HH.lifeYou+1?"mfj":"single") : HH.status;
      const kidsAges = HH.kids.map(k=>y-k.birthYear);
      const wagesBox1 = U.pay - P.pre + P.mbca + O.wages + O.se*.9235;
      const base = {status, ages:[a, spouseAge(y)].filter(v=>v!=null), kids17:kidsAges.filter(x=>x<17).length,
        odc:kidsAges.filter(x=>x>=17&&x<=23).length, kidsAges, wages:wagesBox1, medWages:U.pay+P.mbca+O.wages,
        milPay:M.pay+O.mil, milAge:a, pension:O.pension, iraDist:rmd, ss, interest, nonqd, qd, ltcg:turnoverGain, stcg:0, muni, muniIn,
        otherInc:O.taxable+O.rental, erRoth:0, itemized:itemizedFor(y, status), state:stateFor(y), localRate:HH.localRate, vaExtend:S.vaExtend,
        c529:HH.kids.filter(k=>k.c529>0 && y-k.birthYear<18).map(k=>({ben:k.name, amt:k.c529})), n529:HH.kids.length};
      const G=goalsIn(y), E=EDU.byYear[y]||{short:0, contrib:0, pots:0};
      G.eduShort=E.short;
      /* education the 529s can't cover is paid from the portfolio, like any other goal */
      const spend = S.spend*inflIdx(y) + (a<65 ? HH.health*inflIdx(y) : 0) + G.port + G.cash + E.short;
      const c529tot=E.contrib;
      /* take-home: pay less deferrals, plus pension, VA, SS, other cash, portfolio income */
      const takeHome = U.perDiem + U.pay - P.pre - P.roth - P.aft + P.mbca + M.pay + M.va + O.mil + O.va + O.wages + O.se + O.pension + O.rental + O.taxable + O.taxFree + ss + rmd;
      let need, extraGain=0, sale=0, fromPre=0, R;
      for(let it=0; it<10; it++){
        R=returnFor(Object.assign({}, base, {ltcg:turnoverGain+extraGain, iraDist:rmd+fromPre}), y, S.infl);
        need = spend + c529tot + R.total - (takeHome + fromPre) - (div+interest);
        if(need<=0) break;
        const fromCash=Math.min(need, Math.max(0, cash-S.cashFloor*inflIdx(y)));
        let rem=need-fromCash;
        const gf = tx>0 ? Math.max(0,1-cb/tx) : 0;
        const sell=Math.min(rem, tx); rem-=sell;
        const ng = sell*gf, np = rem>0 ? Math.min(rem*1.3, pre) : 0;
        if(Math.abs(ng-extraGain)<25 && Math.abs(np-fromPre)<25) break;
        extraGain += .7*(ng-extraGain); fromPre += .7*(np-fromPre);
      }
      /* The part of the year's tax that the portfolio's own income causes: dividends, interest and turnover
         gains. The Monte Carlo charges it as a drag on each path's balance, so it scales with that path's
         wealth instead of riding on this one projection's (much larger, by the later years) book. */
      const R0=returnFor(Object.assign({}, base, {interest:0, nonqd:0, qd:0, muni:0, muniIn:0, ltcg:extraGain, iraDist:rmd+fromPre}), y, S.infl);
      const portTax=Math.max(0, R.total-R0.total), pool0=tx+pre+roth+cash;
      /* apply the year's cash flow */
      const flow = -need;            /* + saved, - drawn */
      let fromCash=0, sold=0, fromRoth=0;
      if(flow>=0){ tx+=flow; cb+=flow; }
      else{
        let d=-flow;
        fromCash=Math.min(d, Math.max(0, cash-S.cashFloor*inflIdx(y))); cash-=fromCash; d-=fromCash;
        sold=Math.min(d, tx); if(tx>0) cb-=cb*(sold/tx); tx-=sold; d-=sold;
        const p2=Math.min(d, pre); pre-=p2; d-=p2;
        fromRoth=Math.min(d, roth); roth-=fromRoth; d-=fromRoth;
        if(d>0){ const c2=Math.min(d,cash); cash-=c2; d-=c2; }
      }
      pre = Math.max(0, pre - rmd - fromPre);
      /* contributions and growth */
      pre += P.pre + (HH.k401.erRoth?0:P.er);
      roth += P.roth + P.aft + (HH.k401.erRoth?P.er:0);
      const g = 1+st.er;
      /* cash interest is paid out as income above, so the cash sleeve itself does not grow */
      /* turnover sells winners and buys back at market, so the gain it realised is now basis */
      cb += turnoverGain;
      tx *= 1+priceRet; pre *= g; roth *= g;
      edu = E.pots;
      const total = tx+pre+roth+cash;
      rows.push({y, age:a, spouseAge:spouseAge(y), mortInt:base.itemized.mortgageInt, qd, nonqd, muni, muniIn, united:U.pay, unitedProj:U.proj||0, payOver:!!U.over, perDiem:U.perDiem||0, seat:U.seat, fleet:U.fleet, step:U.step, rate:U.rate, days:U.on?12*S.days:0,
        k401:P, mil:M.pay+O.mil, va:M.va+O.va, ss, other:O.wages+O.se+O.pension+O.rental+O.taxable+O.taxFree, rmd,
        div, interest, spend, goals:G, fed:R.fed, state:R.state, tax:R.total, agi:R.agi, taxIn:Object.assign({}, base, {ltcg:turnoverGain+extraGain, iraDist:rmd+fromPre}), flow, sold, fromCash, fromPre, fromRoth,
        tx, cb, pre, roth, cash, edu, total, real: total/inflIdx(y), netOut: need+fromPre+rmd, portTax, drag: pool0>0 ? portTax/pool0 : 0, contrib: P.pre+P.roth+P.aft+P.er});
    }
    return {rows, er:st.er, vol:st.vol, start:T.investable};
  } finally { S=saveS; }
}
function rowFor(y, proj){ const P=proj||project(); return P.rows.find(r=>r.y===y)||P.rows[0]; }

/* ---------- compare another state (the Tax tab's card, as PIO's) ----------
   A projection row's return (row.taxIn, the income and withdrawals as filed) priced in another state. Only the state
   return changes; the federal return stays as filed (a state's tax moves the federal SALT deduction only when you
   itemize). The projection isn't run again, so tax saved isn't spent or invested. */
function stateOn(row, code, infl){
  const St = returnFor(Object.assign({}, row.taxIn, {state:code, localRate:null}), row.y, infl).state;
  return {code, name:St.name, ti:St.ti, tax:St.tax, local:St.local, total:St.total, note:St.note||""};
}
/* the year's state tax where you live (as the plan has it) beside `code`'s on the same income */
function stateCompare(row, code, infl){
  const St = row.state;
  const mine = {code:St.code, name:St.name, ti:St.ti||0, tax:St.tax||0, local:St.local||0, total:St.total||0, note:St.note||""};
  const other = stateOn(row, code, infl);
  return {y:row.y, mine, other, diff:other.total-mine.total};
}
/* Every year of the plan in today's $: state tax as the plan has it (your state, then the retirement state after a move)
   and as it would be living in `code` every year, on the same income and withdrawals. */
function stateOverPlan(rows, code, infl){
  let mine=0, other=0;
  for(const r of rows){
    const d = Math.pow(1+infl, Math.max(0, r.y-NOW_YEAR));
    mine += (r.state.total||0)/d;
    other += stateOn(r, code, infl).total/d;
  }
  return {mine, other, diff:other-mine, from:rows.length?rows[0].y:null, to:rows.length?rows[rows.length-1].y:null};
}
/* the picker: every state but `exclude`, by name, each with its state + local tax that year */
function compareChoices(row, exclude, infl){
  return STATE_CODES.filter(c=>c!==exclude).map(c=>({code:c, name:STATES[c].n, tax:stateOn(row, c, infl).total}))
    .sort((a,b)=>a.name.localeCompare(b.name));
}
/* the state the card opens on: the retirement state when there is a move, else Florida (Texas for a Floridian) */
function defaultCompare(state, retireState){
  if(retireState && retireState!==state) return retireState;
  return state==="FL" ? "TX" : "FL";
}

/* Monte Carlo job from the projection: start wealth, return, volatility and each year's net
   outflow (spending + tax − income), with plan contributions netted in. */
function mcJob(opts){
  opts=opts||{};
  const P=project(opts.over), end=Math.min(opts.to||HH.planEnd, HH.planEnd);
  /* netOut already counts the year's dividends and interest as income. The paths grow the whole pot at
     er, a total return that includes them, so they are added back here rather than counted twice.
     The tax that portfolio income causes leaves the draw and becomes each year's drag (a share of the
     balance), so a path that has done badly pays less of it and one that has done well pays more. */
  const rows=P.rows.filter(r=>r.y<end);
  const draws=rows.map(r=>r.netOut - r.contrib + r.div + r.interest - r.portTax), drag=rows.map(r=>r.drag);
  return {tot:P.start, er:P.er, vol:P.vol, draws, drag, paths:opts.paths||2000, seed:opts.seed||20261130, every:250};
}

/* ---------- load everything ---------- */
function loadData(D){
  DATA = D;
  if(D && D.unitedPay) takeUnitedPay(D.unitedPay); else UAL_PAY = UAL_PAY_DEFAULT;
  HH = buildHousehold(D);
  BOOK = buildBook(D);
  PROPERTY = buildRealEstate(D);
  MORTGAGE = buildMortgage();
  S = leversFrom(D, HH);
  return HH;
}
