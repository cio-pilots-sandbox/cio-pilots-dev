/* ===================== TAX ENGINE — federal + any state =====================
   One return for one year. Input R (all dollars for that year):
     status     mfj | single | hoh | mfs
     ages       [you, spouse]  (spouse omitted when single)
     kids17     children under 17 at year end (child tax credit)
     odc        other dependents (17+ still claimed)
     kidsAges   ages of every dependent (state child credits)
     wages      W-2 wages after pre-tax 401(k) deferrals (box 1), both spouses
     medWages   Medicare wages (box 5) for the additional Medicare tax; defaults to wages
     milPay     military retired pay (taxable federally), with milAge = retiree's age
     pension    other taxable pensions
     iraDist    IRA / 401(k) pre-tax distributions incl. RMDs
     ss         Social Security benefits received (gross)
     interest, nonqd, qd, ltcg, stcg   investment income (ltcg includes PTP recapture you choose to model)
     muni       tax-exempt (municipal) interest: out of AGI, but counts toward taxing Social Security (§86) and
                is added back on the state return unless it's from the state's own bonds (muniIn)
     muniIn     the part of muni that comes from bonds of the state you live in
     otherInc   any other taxable ordinary income
     erRoth     employer contributions designated Roth (SECURE 2.0 §604) — taxable, not wages
     c529       [{ben, amt}] 529 contributions this year;  n529 = number of 529 accounts (Virginia)
     itemized   {propertyTax, mortgageInt, charity}
     state      two-letter code;  localRate overrides the state's modeled local rate
   VA disability compensation never enters: it is excluded from every return. */

function bandTax(ti, edges, rates){
  let tax=0, prev=0;
  for(let i=0;i<edges.length;i++){
    if(ti>edges[i]){ tax+=(edges[i]-prev)*rates[i]; prev=edges[i]; }
    else return tax+(ti-prev)*rates[i];
  }
  return tax+(ti-prev)*rates[rates.length-1];
}
function ss86(ss, prov, status){
  if(!(ss>0)) return 0;
  const [b1,b2,c2] = FED.ss86[status]||FED.ss86.single;
  if(status==="mfs") return .85*ss;
  if(prov<=b1) return 0;
  if(prov<=b2) return Math.min(.5*ss, .5*(prov-b1));
  return Math.min(.85*ss, .85*(prov-b2)+Math.min(c2,.5*ss));
}
/* Federal AGI and the parts every state starts from. */
function fedAgi(R){
  const n = v => +v||0;
  const ordExSS = n(R.wages)+n(R.milPay)+n(R.pension)+n(R.iraDist)+n(R.interest)+n(R.nonqd)+n(R.stcg)+n(R.otherInc)+n(R.erRoth);
  const prov = ordExSS + n(R.qd) + n(R.ltcg) + n(R.muni) + .5*n(R.ss);
  const ssTax = ss86(n(R.ss), prov, R.status);
  return {ordExSS, ssTax, agi: ordExSS + ssTax + n(R.qd) + n(R.ltcg)};
}
function fedTax(R, y, infl, stateTaxPaid){
  const st = R.status||"mfj", F = fedFor(y, infl||0), n = v => +v||0;
  const A = fedAgi(R), agi = A.agi, magi = agi;
  const people = st==="mfj" ? 2 : 1, ages = (R.ages||[]).slice(0, people);
  const n65 = ages.filter(a=>a>=65).length;
  const std = F.std[st] + n65*F.addl65[st];
  /* Itemized: SALT capped (cap shrinks 30% of MAGI over the threshold, never below $10,000) */
  const it = R.itemized||{};
  let cap = F.salt.cap;
  if(magi>F.salt.phaseStart) cap = Math.max(FED.salt.floor, cap - FED.salt.rate*(magi-F.salt.phaseStart));
  if(st==="mfs") cap = cap/2;
  const salt = Math.min(cap, n(stateTaxPaid) + n(it.propertyTax));
  const itemized = salt + n(it.mortgageInt) + n(it.charity);
  const useItem = itemized > std;
  const ded = useItem ? itemized : std;
  /* OBBBA senior deduction, 2025-2028, taken with either the standard or itemized deduction */
  let senior = 0;
  if(F.seniorOn && n65>0) senior = Math.max(0, n65*FED.senior.amt - FED.senior.rate*Math.max(0, magi-FED.senior.phase[st]));
  const ti = Math.max(0, agi - ded - senior);
  const pref = Math.min(n(R.qd)+n(R.ltcg), ti), ordTi = ti-pref;
  const L0 = F.ltcg0[st], L15 = F.ltcg15[st];
  const g0  = Math.max(0, Math.min(pref, L0-ordTi));
  const g15 = Math.max(0, Math.min(pref-g0, L15-Math.max(ordTi, L0)));
  const g20 = Math.max(0, pref-g0-g15);
  const ordTax = bandTax(ordTi, F.brackets[st], F.rates);
  const cgTax = .15*g15 + .20*g20;
  const nii = n(R.interest)+n(R.nonqd)+n(R.qd)+n(R.ltcg)+n(R.stcg);
  const niit = FED.niit.rate*Math.max(0, Math.min(nii, magi-FED.niit.thr[st]));
  const medW = R.medWages!=null ? n(R.medWages) : n(R.wages);
  const addMed = FED.addMed.rate*Math.max(0, medW-FED.addMed.thr[st]);
  const kids = n(R.kids17), odc = n(R.odc);
  const ctcFull = F.ctcPer*kids + FED.ctc.odc*odc;
  const ctc = Math.max(0, ctcFull - 50*Math.ceil(Math.max(0, magi-FED.ctc.phase[st])/1000));
  const income = ordTax + cgTax;
  /* nonrefundable part limited to income tax; refundable part (per child) can exceed it */
  const ctcUsed = Math.min(ctc, income) + Math.min(Math.max(0, ctc-income), F.ctcRef*kids);
  const total = income + niit + addMed - ctcUsed;
  let marg = F.rates[0];
  F.brackets[st].forEach((e,i)=>{ if(ordTi>e) marg = F.rates[i+1]; });
  return {agi, magi, ssTax:A.ssTax, std, itemized, useItem, salt, saltCap:cap, ded, senior, ti, ordTi, pref, g0, g15, g20,
          ordTax, cgTax, niit, addMed, ctcFull, ctc:ctcUsed, total, marg, n65};
}

/* --------------------- state --------------------- */
function stateMilExclusion(S, R, agi){
  const m = S.mil||{k:"tax"}, pay = +R.milPay||0, age = +R.milAge||0;
  if(!pay) return 0;
  if(m.k==="full"||m.k==="na") return pay;
  if(m.k==="pct") return pay*m.pct;
  if(m.k==="cap"){
    if(m.age && age<m.age) return 0;
    let cap = m.cap;
    if(m.cap65!=null && age>=65) cap = m.cap65; else if(m.cap55!=null && age>=55) cap = m.cap55;
    if(m.agi){
      const lim = R.status==="mfj" ? m.agi.m : m.agi.s;
      if(m.agiTop){ if(agi>=m.agiTop) return 0; if(agi>lim) cap = Math.min(cap, pay)*(m.agiTop-agi)/(m.agiTop-lim); }
      else if(agi>lim) return 0;
    }
    return Math.min(pay, cap);
  }
  return 0;
}
function state529(S, R, agi){
  const p = S.p529; if(!p) return {ded:0, cr:0};
  const list = R.c529||[], tot = list.reduce((a,c)=>a+(+c.amt||0),0);
  if(!tot) return {ded:0, cr:0};
  const mfj = R.status==="mfj";
  if(p.agi && agi > (mfj?p.agi.m:p.agi.s)) return {ded:0, cr:0};
  let base;
  if(p.all) base = tot;
  else {
    const cap = mfj ? p.m : p.s;
    if(p.per==="ben") base = list.reduce((a,c)=>a+Math.min(+c.amt||0, cap),0);
    else if(p.per==="acct") base = Math.min(tot, cap*Math.max(1, +R.n529||list.length));
    else base = Math.min(tot, cap);
  }
  return p.cr ? {ded:0, cr: base*(p.rate||0)} : {ded:base, cr:0};
}
/* Virginia Schedule A. Lines 5a (state income tax), 5b (real estate), mortgage interest and charity come from the
   federal return. Below the Pease threshold the income tax on 5a is taken straight back out on Line 18, so the deduction
   is real estate tax + mortgage interest + charity, with no SALT cap. Above it, 5a is capped at the federal SALT cap,
   the total is cut by the lesser of 3% of AGI over the threshold or 80% of the total, and Line 18 takes out only the
   income tax's share of what is left. */
function vaItemized(I, R, y, infl, agi, fedRes){
  const n = v => +v||0, it = R.itemized||{}, st = R.status||"mfj";
  const other = n(it.propertyTax) + n(it.mortgageInt) + n(it.charity);
  const P = I.pease, thr = (P[st]||P.mfj) * Math.pow(1+(infl||0), Math.max(0, y-P.y));
  if(agi <= thr) return {ded: other, total: other, reduction: 0, thr};
  const inc = Math.min(n(fedRes.incTax), n(fedRes.saltCap));
  const total = inc + other;
  const reduction = Math.min(.03*(agi-thr), .8*total), limited = total - reduction;
  const line18 = total ? inc*limited/total : 0;
  return {ded: Math.max(0, limited-line18), total, reduction, thr};
}
function stateTax(code, R, y, infl, fedRes){
  const S = stateRules(code, y);
  const out = {code, name:S?S.n:code, total:0, tax:0, local:0, credits:0, ti:0, agi:0, milEx:0, ssEx:0, d529:0, std:0, ex:0, note:S?S.note:""};
  if(!S) return out;
  const n = v => +v||0, st = R.status||"mfj", mfj = st==="mfj";
  const A = fedRes || fedAgi(R);
  if(S.t==="none"){
    if(S.capGains){ const g=n(R.ltcg); out.tax = S.capGains.rate*Math.max(0, g-S.capGains.thr) + (S.capGains.top-S.capGains.rate)*Math.max(0,g-S.capGains.topThr); out.total=out.tax; }
    return out;
  }
  const k = Math.pow(1+(infl||0), Math.max(0, y-STATE_YEAR));
  /* brackets index from the year their schedule took effect, or not at all when set in law (fixed) */
  const kb = S.fixed ? 1 : Math.pow(1+(infl||0), Math.max(0, y-(S.yr||STATE_YEAR)));
  let agi = A.agi;
  out.agi = agi;
  /* subtractions */
  out.milEx = stateMilExclusion(S, R, agi);
  let ssEx = 0;
  if(S.ss==="exempt") ssEx = A.ssTax;
  else if(S.ss==="exempt55") ssEx = (R.ages||[])[0]>=55 ? A.ssTax : 0;
  else if(S.ssExempt) ssEx = agi < (mfj?S.ssExempt.m:S.ssExempt.s)*k ? A.ssTax : 0;
  out.ssEx = ssEx;
  let retEx = 0;
  if(S.retireExempt) retEx = n(R.pension)+n(R.iraDist)+(S.mil&&S.mil.k==="full"?0:n(R.milPay));
  const cgEx = S.capGainsExempt ? n(R.ltcg) : 0;
  const s529 = state529(S, R, agi);
  out.d529 = s529.ded;
  /* Municipal interest: every income-tax state taxes interest from other states' bonds (DC is the exception);
     its own bonds are exempt except in the few that tax most of their own (S.muni==="all"). */
  const mIn = Math.min(n(R.muniIn), n(R.muni)), mOut = n(R.muni) - mIn;
  out.muniAdd = S.muni==="none" ? 0 : mOut + (S.muni==="all" ? mIn : 0);
  const sagi = Math.max(0, agi - out.milEx - ssEx - retEx - cgEx - s529.ded + out.muniAdd);
  /* deductions */
  const people = mfj?2:1, deps = n(R.kids17)+n(R.odc);
  let std = 0, stdCredit = 0;
  if(S.std==="fed" || S.std==="fed0") std = fedRes ? fedRes.ded : (fedFor(y,infl).std[st]);
  else if(S.std==="va"){
    const v=vaStdFor(y, R.vaExtend); std = mfj ? v.m : v.s;
    /* Itemize in Virginia when, and only when, the federal return itemizes */
    if(fedRes && fedRes.itemize && S.item){ out.vaItem = vaItemized(S.item, R, y, infl, agi, fedRes); std = out.vaItem.ded; out.itemized = true; }
  }
  else if(Array.isArray(S.std)){
    const v = (mfj ? S.std[1] : S.std[0])*k;
    if(S.stdCr) stdCredit = v; else std = v;
  }
  let ex = 0, exCredit = 0;
  if(S.ex && !(S.exAgi && agi > (mfj?S.exAgi.m:S.exAgi.s))){
    const filers = (mfj ? S.ex[1] : S.ex[0])*k, dep = S.ex[2]*k*deps;
    if(S.exCr===true) exCredit = filers + dep;
    else if(S.exCr==="dep"){ ex = filers; exCredit = dep; }
    else ex = filers + dep;
  }
  out.std = std; out.ex = ex;
  const ti = Math.max(0, sagi - std - ex);
  out.ti = ti;
  const B = (mfj && S.b.m ? S.b.m : S.b.s).map(([from,r])=>[from*kb, r]);
  let tax = 0;
  for(let i=0;i<B.length;i++){
    const lo=B[i][0], hi = i+1<B.length ? B[i+1][0] : Infinity;
    if(ti>lo) tax += (Math.min(ti,hi)-lo)*B[i][1];
  }
  /* state child credits a pilot household can claim */
  let cc = 0;
  if(S.cc){
    const ages = R.kidsAges||[];
    const elig = ages.filter(a=>a<S.cc.age && a>=(S.cc.from||0)).length;
    cc = S.cc.amt*elig;
    if(S.cc.phase){ const thr = mfj?S.cc.phase.m:S.cc.phase.s; if(agi>thr) cc = Math.max(0, cc - (S.cc.step||0)*Math.ceil((agi-thr)/1000)*elig); }
  }
  out.credits = stdCredit + exCredit + s529.cr + cc;
  out.tax = Math.max(0, tax - out.credits);
  const lr = R.localRate!=null && R.localRate!=="" ? +R.localRate : (S.local||0);
  out.local = lr*ti;
  out.total = out.tax + out.local;
  out.cc = cc; out.cr529 = s529.cr;
  let marg = 0; B.forEach(([lo,r])=>{ if(ti>lo) marg=r; });
  out.marg = marg + lr;
  return out;
}
/* Both returns. The state tax (plus property tax) feeds the federal SALT deduction, so it is
   computed first from federal AGI, which does not depend on it. */
function returnFor(R, y, infl){
  const A = fedAgi(R);
  const s = stateTax(R.state, R, y, infl, A);
  const f = fedTax(R, y, infl, s.total);
  /* fed0 / fed-std states use the federal deduction actually taken */
  const S = stateRules(R.state, y);
  if(S && (S.std==="fed" || S.std==="fed0")){
    const s2 = stateTax(R.state, R, y, infl, Object.assign({}, A, {ded:f.ded}));
    return {fed:f, state:s2, total:f.total+s2.total, agi:f.agi};
  }
  /* States that make you itemize when the federal return does (Virginia). The state income tax deducted on both returns
     is this year's tax at the standard deduction, as on the federal pass. If itemizing in the state lowers its tax enough
     that the federal return would no longer itemize, both stay on the standard deduction. */
  if(S && S.item && f.useItem){
    const s2 = stateTax(R.state, R, y, infl, Object.assign({}, A, {itemize:true, incTax:s.total, saltCap:f.saltCap}));
    const f2 = fedTax(R, y, infl, s2.total);
    if(f2.useItem) return {fed:f2, state:s2, total:f2.total+s2.total, agi:f2.agi};
  }
  return {fed:f, state:s, total:f.total+s.total, agi:f.agi};
}
