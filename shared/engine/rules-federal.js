/* ===================== FEDERAL TAX RULES =====================
   Tax year 2027 figures. Sources: Rev. Proc. 2026-35 (brackets, standard deduction, capital-gain
   breakpoints, additional deduction for age 65+, child tax credit); IRS Notice 2026-66 (plan limits);
   P.L. 119-21 ("One Big Beautiful Bill Act", OBBBA) for the senior deduction (2025-2028), the SALT cap
   and the $20,000 K-12 limit for 529 plans.
   Statutory amounts that do not index are marked. Later years are indexed with the inflation
   lever and rounded the way the Code rounds (down to $50 for brackets). Earlier years that have
   their own published table (FED_PRIOR) use it as printed, so a 2026 year is not taxed on 2027 law.
   Every figure here is shown on the Tax rules page with its source, so a pilot can check it. */
var FED_YEAR = 2027;
var FED = {
  year: 2027,
  /* ordinary brackets: upper edge of each band; the last rate has no edge */
  rates: [.10,.12,.22,.24,.32,.35,.37],
  brackets: {
    mfj:    [25600, 104050, 218250, 416650, 529100, 793650],
    single: [12800,  52025, 109125, 208325, 264550, 661375],
    hoh:    [18250,  69650, 109100, 208300, 264550, 661350],
    mfs:    [12800,  52025, 109125, 208325, 264550, 396825]
  },
  std:      {mfj:33200, single:16600, hoh:24925, mfs:16600},
  /* additional standard deduction per person 65+ (or blind) */
  addl65:   {mfj:1700, single:2100, hoh:2100, mfs:1700},
  /* qualified dividends and long-term gains: top of the 0% and 15% bands (taxable income) */
  ltcg0:    {mfj:102100, single:51050, hoh:68350, mfs:51050},
  ltcg15:   {mfj:633600, single:563200, hoh:598400, mfs:316800},
  /* OBBBA §70103: $6,000 per person 65+, 2025 through 2028, phased out 6% of MAGI above the threshold. Not indexed. */
  senior:   {amt:6000, first:2025, last:2028, phase:{mfj:150000, single:75000, hoh:75000, mfs:75000}, rate:.06},
  /* OBBBA: per child under 17, indexed and rounded down to $100: $2,300 for 2027, $1,800 of it refundable.
     Credit for other dependents $500, not indexed. Phase-out $50 per $1,000 of MAGI over $400k joint / $200k other, not indexed. */
  ctc:      {perChild:2300, refundable:1800, odc:500, phase:{mfj:400000, single:200000, hoh:200000, mfs:200000}},
  /* Net investment income tax and additional Medicare tax: statutory, never indexed */
  niit:     {rate:.038, thr:{mfj:250000, single:200000, hoh:200000, mfs:125000}},
  addMed:   {rate:.009, thr:{mfj:250000, single:200000, hoh:200000, mfs:125000}},
  /* SALT cap (OBBBA §70120): $40,000 for 2025 ($20,000 MFS), then 101% of the prior year through 2029
     ($40,400 in 2026, $40,804 in 2027), back to $10,000 in 2030. Reduced by 30% of MAGI above $500,000
     (2025; also +1%/yr: $510,050 in 2027), never below $10,000. Statutory, so not tied to the inflation lever. */
  salt:     {base:2025, cap0:40000, phase0:500000, floor:10000, rate:.30, grow:.01, last:2029},
  /* IRC §86: thresholds are statutory and never index */
  ss86:     {mfj:[32000,44000,6000], single:[25000,34000,4500], hoh:[25000,34000,4500], mfs:[0,0,0]},
  /* Retirement plan limits, IRS Notice 2026-66 */
  plan:     {g402:25500, c415:75000, comp:375000, catch50:8500, catch60:11750, ira:7500, iraCatch:1100, rothCatchWage:155000},
  /* 529 qualified K-12 tuition, per beneficiary per year, from 2026 (OBBBA). Not indexed. */
  k12_529:  20000,
  /* RMD start: 73 for those born 1951-1959, 75 for 1960 and later (SECURE 2.0) */
  rmdAge:   by => by >= 1960 ? 75 : 73,
  sources: [
    ["Rev. Proc. 2026-35 (2027 inflation adjustments)", "https://www.irs.gov/pub/irs-drop/rp-26-35.pdf"],
    ["IRS Notice 2026-66 (2027 plan limits)", "https://www.irs.gov/newsroom/401k-limit-increases-to-25500-for-2027-ira-limit-remains-7500"],
    ["P.L. 119-21 (OBBBA) — child tax credit, senior deduction, SALT, 529 K-12", "https://www.congress.gov/bill/119th-congress/house-bill/1"],
    ["IRC §86 — taxation of Social Security", "https://www.law.cornell.edu/uscode/text/26/86"]
  ]
};
/* Earlier published tables, used as printed for their own year (Rev. Proc. 2025-32, IRS Notice 2025-67). */
var FED_PRIOR = {
  2026: {
    brackets: {
      mfj:    [24800, 100800, 211400, 403550, 512450, 768700],
      single: [12400,  50400, 105700, 201775, 256225, 640600],
      hoh:    [17700,  67450, 105700, 201750, 256200, 640600],
      mfs:    [12400,  50400, 105700, 201775, 256225, 384350]
    },
    std:    {mfj:32200, single:16100, hoh:24150, mfs:16100},
    addl65: {mfj:1650, single:2050, hoh:2050, mfs:1650},
    ltcg0:  {mfj:98900, single:49450, hoh:66200, mfs:49450},
    ltcg15: {mfj:613700, single:545500, hoh:579600, mfs:306850},
    ctc:    {perChild:2200, refundable:1700},
    plan:   {g402:24500, c415:72000, comp:360000, catch50:8000, catch60:11250, ira:7500, iraCatch:1100, rothCatchWage:150000}
  }
};
var ULT = {72:27.4,73:26.5,74:25.5,75:24.6,76:23.7,77:22.9,78:22.0,79:21.1,80:20.2,81:19.4,82:18.5,83:17.7,84:16.8,85:16.0,
  86:15.2,87:14.4,88:13.7,89:12.9,90:12.2,91:11.5,92:10.8,93:10.1,94:9.5,95:8.9,96:8.4,97:7.8,98:7.3,99:6.8,100:6.4,101:6.0,
  102:5.6,103:5.2,104:4.9,105:4.6};

/* SALT cap and phase-out start for a year (statutory schedule, not the inflation lever). */
function saltFor(y){
  const T = FED.salt;
  if(y > T.last) return {cap:T.floor, phaseStart:Infinity};
  const g = Math.pow(1+T.grow, Math.max(0, y-T.base));
  return {cap:Math.round(T.cap0*g*100)/100, phaseStart:Math.round(T.phase0*g*100)/100};
}
/* Plan limits for a year: a published table as printed, or the latest one indexed by the lever.
   Returns the table and the inflation factor to apply. */
function fedPlanFor(y, infl){
  const H = FED_PRIOR[y];
  if(H && H.plan) return {P:H.plan, k:1};
  return {P:FED.plan, k:Math.pow(1+(infl||0), Math.max(0, y-FED.year))};
}
/* Federal figures for any year: the year's own published table if there is one, otherwise the
   latest table indexed by the inflation lever. */
function fedFor(y, infl){
  const H = FED_PRIOR[y];
  const T = H ? Object.assign({}, FED, H, {ctc:Object.assign({}, FED.ctc, H.ctc)}) : FED;
  const k = H ? 1 : Math.pow(1+(infl||0), Math.max(0, y-FED.year));
  const r50 = v => Math.floor(v*k/50)*50, r100 = v => Math.floor(v*k/100)*100;
  const mapS = (o, f) => Object.fromEntries(Object.entries(o).map(([s,v]) => [s, Array.isArray(v) ? v.map(f) : f(v)]));
  const ctcPer = r100(T.ctc.perChild);
  return {
    rates: FED.rates,
    brackets: mapS(T.brackets, r50),
    std: mapS(T.std, r50),
    addl65: mapS(T.addl65, r50),
    ltcg0: mapS(T.ltcg0, r50),
    ltcg15: mapS(T.ltcg15, r50),
    seniorOn: y >= FED.senior.first && y <= FED.senior.last,
    ctcPer,
    ctcRef: Math.min(ctcPer, r100(T.ctc.refundable)),
    salt: saltFor(y)
  };
}
