/* ===================== UNITED PILOT PAY =====================
   Hourly rates by longevity year (1-12), captain and first officer, four pay categories.
   Effective January 1, 2026 under the 2023 United-ALPA contract, as published by Airline Pilot
   Central. Each pilot can replace these with the rates on their own Pay_Rates sheet (for example a
   blended fleet rate) in the CIO Sheet's United Pay tab; whatever the sheet sends wins.

   Pay for a year = the sum of twelve months of credit hours x that month's hourly rate. A month is paid at
   the longevity step in effect at its end, so the anniversary month (date of hire on the Profile) is the first
   month at the new step; the seat and fleet change from January of the change year. Rates rise by the "raise after 2026"
   assumption every January after the table's year, including after the scale tops out at year 12.
   Checked December 2026: no official 2027 table found. One pay site (Rotate) lists a January 2027
   bid-period raise of 3.0% (widebody CA yr 12 $498.25, narrowbody FO yr 1 $129.29), not confirmed
   against the contract; set the raise lever to 3% for 2027 or load the new rates on the sheet. */
/* Per diem: paid for every hour away from base. A month's per diem = days away × 24 hours × 0.82 × $3.15 an hour,
   the planning formula United pilots use (0.82 is the share of the 24 hours that a day away pays per diem for).
   Paid under an accountable plan, so it is not on the W-2: the plan counts it as tax-free cash. The hourly rate is the
   Profile tab's "Per diem rate an hour" (ualPerDiemRate), $3.15 when the sheet leaves it blank, and is held flat. */
var UAL_PER_DIEM = {rate:3.15, hoursPerDay:24, share:.82};
function ualPerDiem(daysPerMonth, rate){
  const r = rate==null || !isFinite(rate) || rate<0 ? UAL_PER_DIEM.rate : rate;
  return Math.max(0, +daysPerMonth||0)*UAL_PER_DIEM.hoursPerDay*UAL_PER_DIEM.share*r*12;
}

var UAL_PAY_DEFAULT = {
  effective: "2026-01-01",
  source: "United-ALPA 2023 contract, rates effective Jan 1, 2026 (Airline Pilot Central)",
  categories: {
    WB: {label:"Widebody (787, 777, 767-400, A350)",
      CA:[443.85,447.45,451.12,454.76,458.40,462.00,465.64,469.22,472.87,476.47,480.09,483.74],
      FO:[125.52,239.41,280.15,286.94,293.79,301.24,309.61,316.72,320.17,324.52,327.42,330.44]},
    MS: {label:"Midsize (767-300, 757-200/300, A321neo/XLR)",
      CA:[368.14,371.26,374.27,377.31,380.51,383.48,386.33,389.52,392.29,396.50,400.77,404.92],
      FO:[125.52,198.62,232.42,238.10,243.92,250.02,256.92,262.94,265.60,270.01,273.34,276.56]},
    LNB:{label:"Large narrowbody (737-900, 737 MAX 9/10)",
      CA:[358.02,360.83,363.66,366.61,369.59,372.56,375.48,378.42,381.43,384.27,387.28,390.30],
      FO:[125.52,193.02,225.86,231.32,236.88,242.91,249.70,255.47,258.21,261.73,264.13,266.58]},
    NB: {label:"Narrowbody (737-700/800/MAX 8, A319, A320)",
      CA:[356.46,359.23,362.07,365.00,367.95,370.84,373.73,376.65,379.59,382.47,385.40,388.27],
      FO:[125.52,192.22,224.85,230.32,235.86,241.75,248.51,254.25,256.97,260.44,262.83,265.19]}
  }
};
/* Fleet choices on the Profile tab and the pay category each one uses. "Custom" reads the Custom
   columns of the United Pay tab (for a blended rate from the pilot's own Pay_Rates sheet). */
var UAL_FLEETS = {
  "787":"WB", "777":"WB", "767-400":"WB", "A350":"WB",
  "767-300":"MS", "757":"MS", "A321neo/XLR":"MS",
  "737-900/MAX 9":"LNB", "737 MAX 10":"LNB",
  "737-700/800/MAX 8":"NB", "A319/A320":"NB",
  "Airbus blended (custom)":"CUSTOM", "737 blended (custom)":"CUSTOM", "Custom":"CUSTOM"
};
var UAL_PAY = UAL_PAY_DEFAULT;
var UAL_MANDATORY_AGE = 65;

function ualRates(fleet, seat){
  const cat = UAL_FLEETS[fleet] || fleet || "NB";
  const C = UAL_PAY.categories[cat] || UAL_PAY.categories.NB;
  const r = C[seat==="CA"?"CA":"FO"];
  return (r && r.length) ? r : UAL_PAY_DEFAULT.categories.NB[seat==="CA"?"CA":"FO"];
}
function ualTableYear(){ return +String(UAL_PAY.effective||"2026").slice(0,4) || 2026; }
/* Hourly rate on a given date. Longevity year 1 begins on the date of hire; it steps on each
   anniversary and stops at 12. From January of the change year (Profile: seat or fleet change year) the pilot
   flies the seat and fleet after the change; longevity carries over, as it does at United. */
/* A date of hire as a local date: "2025-12-02" is December 2 wherever the phone is, not midnight UTC. */
function ualDate(v){
  if(v instanceof Date) return v;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v||""));
  return m ? new Date(+m[1], +m[2]-1, +m[3]) : new Date(v);
}
function ualRateOn(date, p){
  const doh = ualDate(p.doh);
  let yrs = date.getFullYear()-doh.getFullYear();
  const anniv = new Date(date.getFullYear(), doh.getMonth(), doh.getDate());
  if(date < anniv) yrs -= 1;
  const step = Math.max(1, Math.min(12, yrs+1));
  const up = p.upgradeYear && date.getFullYear() >= p.upgradeYear;
  const seat = up ? (p.changeSeat||"CA") : (p.seat||"FO");
  const fleet = up && p.upgradeFleet ? p.upgradeFleet : p.fleet;
  const base = ualRates(fleet, seat)[step-1];
  const n = Math.max(0, date.getFullYear()-ualTableYear());
  return {rate: base*Math.pow(1+(p.raise||0), n), step, seat, fleet};
}
/* A calendar year's pay, month by month: each month's credit hours at the rate for the step in effect at the
   month's end. In the year of hire, the hire month is paid from the date of hire (by days) and earlier months
   not at all. step and rate are the step that applies in most of the year's paid months and its table rate. */
function ualYearPay(y, p){
  if(!p || !p.doh) return {pay:0, hours:0, rate:0, step:0, seat:"", days:0};
  const mh = p.hours||85;
  const doh = ualDate(p.doh);
  let pay=0, hours=0, last=null;
  const months={};                       /* step -> {n, info} */
  for(let m=0; m<12; m++){
    const end = new Date(y, m+1, 0), dim = end.getDate();
    let frac = 1;
    if(end < doh) frac = 0;
    else if(y===doh.getFullYear() && m===doh.getMonth()) frac = (dim-doh.getDate()+1)/dim;
    if(!frac) continue;
    const r = ualRateOn(end, p);
    pay += r.rate*mh*frac; hours += mh*frac; last = r;
    const k = months[r.step] || (months[r.step] = {n:0, r});
    k.n += frac;
  }
  if(!last) return {pay:0, hours:0, rate:0, step:0, seat:"", days:0};
  /* the step paid in most months; a tie goes to the later step */
  const main = Object.values(months).reduce((a,b)=> b.n>=a.n ? b : a).r;
  return {pay, hours, rate:main.rate, step:main.step, seat:main.seat, fleet:main.fleet};
}
/* Load rates from the sheet's United Pay block, if present: {effective, categories:{KEY:{CA:[...],FO:[...]}}} */
function takeUnitedPay(block){
  if(!block || !block.categories) return false;
  const cats = {};
  for(const [k,v] of Object.entries(UAL_PAY_DEFAULT.categories)) cats[k] = {label:v.label, CA:v.CA.slice(), FO:v.FO.slice()};
  for(const [k,v] of Object.entries(block.categories)){
    const ok = a => Array.isArray(a) && a.length===12 && a.every(x=>isFinite(+x) && +x>0);
    if(ok(v.CA) || ok(v.FO)) cats[k] = {label:v.label||k, CA: ok(v.CA)?v.CA.map(Number):(cats[k]||{}).CA, FO: ok(v.FO)?v.FO.map(Number):(cats[k]||{}).FO};
  }
  UAL_PAY = {effective: block.effective||UAL_PAY_DEFAULT.effective, source: block.source||"CIO Sheet, United Pay tab", categories:cats};
  return true;
}
