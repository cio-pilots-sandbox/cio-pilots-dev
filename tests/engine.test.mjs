/* Engine tests. Every expected value is worked out by hand in the test, never read off the engine. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble, sites, pagesVersion, buildStamp } from '../scripts/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['rules-federal.js', 'rules-states.js', 'united-pay.js', 'tax.js', 'plan.js', 'monte-carlo.js', 'sample.js'];
function engine() {
  const ctx = { console };
  vm.createContext(ctx);
  vm.runInContext(FILES.map(f => fs.readFileSync(path.join(ROOT, 'shared/engine', f), 'utf8')).join('\n') +
    '\n;globalThis.E={buildBook,project,bookAttribution,mortgageIntFor,get NOW_YEAR(){return NOW_YEAR},netWorth,fedTax,stateTax,returnFor,fedAgi,stateCompare,stateOverPlan,compareChoices,defaultCompare,ualYearPay,loadData,project,mcPaths,mcJob,bookTotals,get S(){return S},ualPerDiem,get UAL_PER_DIEM(){return UAL_PER_DIEM},get PAY_OVER(){return PAY_OVER},get EDU_OVER(){return EDU_OVER},schoolFor,schoolBase,get HH(){return HH},eduPlan,goalsIn,SAMPLE,STATES,FED,plan401,limits};', ctx);
  return ctx.E;
}
const near = (a, b, tol = 0.5) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const base = o => Object.assign({ status: 'mfj', ages: [44, 43], kids17: 0, odc: 0, kidsAges: [], wages: 0, state: 'TX' }, o);

test('federal MFJ 2026: $200k wages, two kids', () => {
  const E = engine();
  const f = E.fedTax(base({ wages: 200000, kids17: 2 }), 2026, 0, 0);
  /* TI = 200,000 - 32,200 = 167,800. 10% of 24,800 + 12% of 76,000 + 22% of 67,000 */
  const hand = 2480 + 9120 + 0.22 * (167800 - 100800);
  near(f.ordTax, hand);
  near(f.total, hand - 2 * 2200);
});

test('federal brackets reach 37% and NIIT/additional Medicare apply', () => {
  const E = engine();
  const f = E.fedTax(base({ wages: 1000000, qd: 100000 }), 2026, 0, 0);
  /* ordinary TI = 1,000,000 - 32,200 = 967,800 */
  const B = [24800, 100800, 211400, 403550, 512450, 768700], R = [.10, .12, .22, .24, .32, .35, .37];
  let t = 0, prev = 0; for (let i = 0; i < 6; i++) { t += (B[i] - prev) * R[i]; prev = B[i]; } t += (967800 - 768700) * .37;
  near(f.ordTax, t);
  near(f.cgTax, 100000 * .20);                         /* all of it above the $613,700 15% band */
  near(f.niit, .038 * 100000);
  near(f.addMed, .009 * (1000000 - 250000));
});

test('Virginia: military subtraction capped at $40,000, HB30 standard deduction, $930 exemptions', () => {
  const E = engine();
  const R = base({ wages: 200000, milPay: 50000, milAge: 44, kids17: 2, state: 'VA' });
  const s = E.stateTax('VA', R, 2026, 0);
  /* VAGI 250,000 - 40,000 = 210,000; less 17,500 and 4 x 930 = 188,780 */
  const ti = 210000 - 17500 - 4 * 930;
  near(s.ti, ti);
  near(s.tax, 60 + 60 + 600 + (ti - 17000) * .0575);
  const s27 = E.stateTax('VA', R, 2027, 0);
  near(s27.ti, 210000 - 18400 - 4 * 930);
});

test('no-income-tax states charge nothing; Washington taxes only large gains', () => {
  const E = engine();
  for (const c of ['TX', 'FL', 'NV', 'TN', 'SD', 'WY', 'AK', 'NH']) assert.equal(E.stateTax(c, base({ wages: 300000 }), 2026, 0).total, 0, c);
  near(E.stateTax('WA', base({ ltcg: 300000 }), 2026, 0).total, .07 * (300000 - 278000));
});

test('California military exclusion disappears above the AGI limit', () => {
  const E = engine();
  const lo = E.stateTax('CA', base({ wages: 150000, milPay: 40000, milAge: 50 }), 2026, 0);
  const hi = E.stateTax('CA', base({ wages: 300000, milPay: 40000, milAge: 50 }), 2026, 0);
  assert.equal(lo.milEx, 20000);
  assert.equal(hi.milEx, 0);
});

test('SALT cap shrinks 30% of MAGI over $505,000, never below $10,000', () => {
  const E = engine();
  const f = E.fedTax(base({ wages: 605000, itemized: { propertyTax: 50000 } }), 2026, 0, 30000);
  near(f.saltCap, 40400 - .30 * 100000);
  const g = E.fedTax(base({ wages: 900000, itemized: { propertyTax: 50000 } }), 2026, 0, 30000);
  near(g.saltCap, 10000);
});

test('Social Security: §86 thresholds, 85% cap', () => {
  const E = engine();
  const A = E.fedAgi(base({ ss: 40000, pension: 100000 }));
  /* provisional = 100,000 + 20,000; taxable = min(.85 x 40,000, .85 x (120,000-44,000) + min(6,000, 20,000)) */
  near(A.ssTax, Math.min(.85 * 40000, .85 * (120000 - 44000) + 6000));
});

test('United pay goes month by month: the anniversary month is the first at the new step, with the January raise', () => {
  const E = engine();
  const p = { doh: new Date(2022, 5, 15), seat: 'FO', fleet: 'A319/A320', hours: 85, raise: .025 };
  const r = E.ualYearPay(2027, p);
  /* Jan-May (5 months) at year 5 ($235.86), Jun-Dec (7 months) at year 6 ($241.75), 85 hours a month;
     2027 is one raise past the 2026 table */
  near(r.pay, (5 * 235.86 + 7 * 241.75) * 85 * 1.025, 0.01);
  /* the table shows the step paid in most months (6) and its rate */
  assert.equal(r.step, 6); near(r.rate, 241.75 * 1.025, 0.001);
  const up = E.ualYearPay(2031, Object.assign({}, p, { upgradeYear: 2030 }));
  /* 2031: Jan-May captain year 9 ($379.59), Jun-Dec year 10 ($382.47); five raises */
  near(up.pay, (5 * 379.59 + 7 * 382.47) * 85 * Math.pow(1.025, 5), 0.01);
  /* Hired 2025-12-02, narrowbody FO, 80 hours, no raise. 2026: Jan-Nov step 1 ($125.52), December step 2 ($192.22):
     11 x 125.52 x 80 + 192.22 x 80 = 110,457.60 + 15,377.60 = 125,835.20. Step 1 is most of the year. */
  const h = E.ualYearPay(2026, { doh: '2025-12-02', seat: 'FO', fleet: 'A319/A320', hours: 80, raise: 0 });
  near(h.pay, 125835.20, 0.01);
  assert.equal(h.step, 1); near(h.rate, 125.52, 0.001);
  /* Hire year: hired Dec 2, 2025, so December is paid for 30 of 31 days at step 1 and nothing before it */
  const h0 = E.ualYearPay(2025, { doh: '2025-12-02', seat: 'FO', fleet: 'A319/A320', hours: 80, raise: 0 });
  near(h0.pay, 125.52 * 80 * 30 / 31, 0.01);
});

test('§415(c): company contribution goes first, excess paid as cash', () => {
  const E = engine();
  E.loadData(E.SAMPLE);
  const P = E.plan401(2026, 450000);
  /* 18% of min(450,000, 360,000) = 64,800 under the $72,000 limit; 18% of 450,000 = 81,000, so 16,200 is cash */
  near(P.er, 64800);
  near(P.mbca, 81000 - 64800);
  /* 64,800 company + 24,500 Roth deferral already exceed $72,000, so no after-tax room is left */
  assert.equal(P.aft, 0);
});

test('Monte Carlo with zero volatility and no draws compounds at exp(er)', () => {
  const E = engine();
  const r = E.mcPaths({ tot: 1000000, er: .06, vol: 0, draws: [0, 0, 0, 0, 0], paths: 50, seed: 1 });
  near(r.med, 1000000 * Math.exp(.06 * 5), 1);
  assert.equal(r.dead, 0);
});

test('Monte Carlo drag takes its share of the balance before the year\'s growth', () => {
  const E = engine();
  /* by hand: v = v x (1 - drag) x e^0.06 - draw, three years */
  let v = 1000000; const drag = [.01, .02, 0], draws = [30000, 0, 50000];
  for (let t = 0; t < 3; t++) v = v * (1 - drag[t]) * Math.exp(.06) - draws[t];
  const r = E.mcPaths({ tot: 1000000, er: .06, vol: 0, draws, drag, paths: 20, seed: 1 });
  near(r.med, v, 1e-6);
});

/* A retired single filer in Texas with a $1M taxable book: no pay, no pensions, no Social Security. */
function retiree(E, port, profile) {
  E.loadData({ profile: Object.assign({ birthYear: 1960, spouse: 'No', filingStatus: 'Single', state: 'Texas', ualLastYear: 2020,
      milRetired: 'No', healthPre65: 0, inflation: '2.5%', equityReturn: '7%', cashYield: '3.5%', riskPolicy: 'Growth' }, profile),
    accounts: [{ code: 'TB', owner: 'You', type: 'Taxable brokerage', include: 'Yes' }],
    portfolio: port, income: [], dependents: [], goals: [], realEstate: [] });
}

test('Monte Carlo draw is spending less outside income; dividends are not credited twice', () => {
  const E = engine();
  /* $10,000 of dividends, no gain in the book: federal tax is zero (all inside the deduction and the 0% band) */
  retiree(E, [{ account: 'TB', ticker: 'VTI', shares: 1000, price: 1000, cost: 1000000, div: 10000, assetClass: 'U.S. equity' }], { spending: 50000 });
  const P = E.project();
  assert.equal(P.rows[0].tax, 0);
  /* The paths grow the whole book at a total return that already holds the $10,000, so the first year's
     draw is the full $50,000 of spending, not $40,000. */
  const J = E.mcJob({ paths: 10 });
  near(J.draws[0], 50000, 1);
  assert.equal(J.drag[0], 0);
});

test('turnover gains become basis, so the same gain is not realised again', () => {
  const E = engine();
  /* $1M book on $500,000 of basis, $10,000 dividends, nothing spent. Year one: turnover realises
     3% x 1,000,000 x (1 - 0.5) = 15,000 of gain; with the dividends that is 25,000 of qualified income in the 0% band,
     so no tax. The $10,000 of dividends is reinvested (basis 510,000) and the $15,000 sold and bought back is now basis too. */
  retiree(E, [{ account: 'TB', ticker: 'VTI', shares: 1000, price: 1000, cost: 500000, div: 10000, assetClass: 'U.S. equity' }], { spending: 0 });
  const r = E.project().rows[0];
  assert.equal(r.tax, 0);
  near(r.cb, 500000 + 10000 + 15000, 1);
});

test('sample pilot projects to the end of the plan without NaN', () => {
  const E = engine();
  E.loadData(E.SAMPLE);
  const P = E.project();
  assert.ok(P.rows.length > 40);
  for (const r of P.rows) assert.ok(Number.isFinite(r.total) && Number.isFinite(r.tax), String(r.y));
  /* United pay stops after the last year flown */
  assert.equal(P.rows.find(r => r.y === E.S.lastFly + 1).united, 0);
});

test('every state has a name and military rule, and brackets ascend', () => {
  const E = engine();
  assert.equal(Object.keys(E.STATES).length, 51);
  for (const [c, s] of Object.entries(E.STATES)) {
    assert.ok(s.n && s.mil, c);
    if (s.t === 'none') continue;
    for (const k of ['s', 'm']) { const b = s.b[k] || s.b.s; for (let i = 1; i < b.length; i++) assert.ok(b[i][0] > b[i - 1][0], c + k); }
  }
});

test('529: K-12 draws are capped at $20,000 a year; the rest and any 529 shortfall come from the portfolio', () => {
  const E = engine();
  const D = JSON.parse(JSON.stringify(E.SAMPLE));
  D.profile.inflation = 0;
  D.profile.return529 = '6%';
  const Y = new Date().getFullYear();
  D.dependents = [{ name: 'Kid', birthYear: Y - 10, c529: 0, bal529: 100000, k12Tuition: 30000, k12Start: Y + 1, k12End: Y + 1 }];
  D.goals = [];
  E.loadData(D);
  const k = E.eduPlan().kids[0];
  const r = k.rows.find(x => x.y === Y + 1);
  /* pot 100,000 grows 6% to 106,000; the 529 may pay only 20,000 of the 30,000 */
  assert.equal(r.from529, 20000);
  assert.equal(r.short, 10000);
  near(E.eduPlan().byYear[Y + 1].pots, 106000 - 20000);
  /* the Goals table's 529 balance column: 106,000 − 20,000 = 86,000 left after that year's draw */
  near(r.end, 86000);
  /* the 10,000 lands in that year's spending */
  const withK12 = E.project().rows.find(x => x.y === Y + 1).spend;
  D.dependents[0].k12Tuition = 0; E.loadData(D);
  const without = E.project().rows.find(x => x.y === Y + 1).spend;
  near(withK12 - without, 10000);
});

test('529s grow at the stock return plus 1% and college costs rise with inflation unless the Profile says otherwise', () => {
  const E = engine();
  const D = JSON.parse(JSON.stringify(E.SAMPLE));
  D.profile.inflation = '3%';
  D.profile.equityReturn = '5%';
  const Y = new Date().getFullYear();
  D.dependents = [{ name: 'Kid', birthYear: Y - 16, c529: 0, bal529: 100000, collegeCost: 10000, collegeStart: Y + 2, collegeYears: 1 }];
  D.goals = [];
  E.loadData(D);
  let r = E.eduPlan().kids[0].rows[0];
  /* by hand: 100,000 x 1.06^2 = 112,360 in the pot; 10,000 x 1.03^2 = 10,609 of college */
  near(r.want, 10609);
  near(E.eduPlan().byYear[Y + 2].pots, 112360 - 10609);
  near(r.end, 101751);
  /* Profile rows: 9% in the 529, college 2% above inflation: 100,000 x 1.09^2 = 118,810; 10,000 x 1.05^2 = 11,025 */
  D.profile.return529 = '9%';
  D.profile.collegeOverInflation = '2%';
  E.loadData(D);
  r = E.eduPlan().kids[0].rows[0];
  near(r.want, 11025);
  near(E.eduPlan().byYear[Y + 2].pots, 118810 - 11025);
});

test('school years edited on the phone replace the sheet\'s spans year by year until the sheet changes', () => {
  const E = engine();
  const D = JSON.parse(JSON.stringify(E.SAMPLE));
  D.profile.inflation = 0;
  D.profile.return529 = '0%';
  D.profile.collegeOverInflation = 0;
  const Y = new Date().getFullYear();
  /* sheet: K-12 in Y+1 and Y+2 at 15,000; college Y+3..Y+6 at 40,000; 200,000 in the 529, no growth */
  D.dependents = [{ name: 'Kid', birthYear: Y - 15, c529: 0, bal529: 200000, k12Tuition: 15000, k12Start: Y + 1, k12End: Y + 2,
    collegeCost: 40000, collegeStart: Y + 3, collegeYears: 4 }];
  D.goals = [];
  E.loadData(D);
  let k = E.eduPlan().kids[0];
  /* by hand: 2 x 15,000 + 4 x 40,000 = 190,000 paid, 10,000 left */
  near(k.paid, 190000);
  near(k.pot, 10000);
  /* edit: drop K-12 in Y+2 and college in Y+6, add a fifth college year in Y+7, K-12 now 18,000 and college 45,000 */
  const kid = E.HH.kids[0];
  E.EDU_OVER.kid = { base: E.schoolBase(kid), k12: 18000, college: 45000,
    years: { [Y + 1]: 'K-12', [Y + 3]: 'College', [Y + 4]: 'College', [Y + 5]: 'College', [Y + 7]: 'College' } };
  k = E.eduPlan().kids[0];
  /* by hand: 18,000 + 4 x 45,000 = 198,000 from the 529, 2,000 left; nothing in Y+2 or Y+6 */
  assert.deepEqual([...k.rows.map(r => r.y)], [Y + 1, Y + 3, Y + 4, Y + 5, Y + 7]);
  near(k.paid, 198000);
  near(k.pot, 2000);
  assert.equal(E.schoolFor(kid).edited, true);
  /* putting Y+6 back as well: six school years want more than the pot holds */
  E.EDU_OVER.kid.years[Y + 6] = 'College';
  k = E.eduPlan().kids[0];
  near(k.short, 18000 + 5 * 45000 - 200000);   /* 243,000 wanted − 200,000 in the pot = 43,000 */
  /* the sheet changes this child's college start: the edit lapses and the sheet's years come back */
  D.dependents[0].collegeStart = Y + 4;
  E.loadData(D);
  assert.equal(E.schoolFor(E.HH.kids[0]).edited, false);
  k = E.eduPlan().kids[0];
  assert.deepEqual([...k.rows.map(r => r.y)], [Y + 1, Y + 2, Y + 4, Y + 5, Y + 6, Y + 7]);
});

test('a 529 goal larger than the pot sends the remainder to the portfolio', () => {
  const E = engine();
  const D = JSON.parse(JSON.stringify(E.SAMPLE));
  D.profile.inflation = 0;
  const Y = new Date().getFullYear();
  D.dependents = [{ name: 'Kid', birthYear: Y - 17, c529: 0, bal529: 50000 }];
  D.goals = [{ name: 'Car for Kid', year: Y, amount: 80000, source: '529', kid: 'Kid', years: 1, inflate: 'No' }];
  E.loadData(D);
  const r = E.eduPlan().kids[0].rows[0];
  /* current year: no growth yet, so 50,000 from the 529 and 30,000 short */
  assert.equal(r.from529, 50000);
  assert.equal(r.short, 30000);
  assert.equal(r.end, 0);
  assert.equal(E.goalsIn(Y).port, 0);
});

test('net worth: holdings + 529s + property − mortgages; custodial money is the child\'s', () => {
  const E = engine();
  E.loadData(E.SAMPLE);
  /* Sample holdings at shares × price, 529 accounts apart:
     JB 900×330 + 1200×72 + 800×50.5 + 85,000×1 = 297,000 + 86,400 + 40,400 + 85,000 = 508,800
     YRIRA 150×610 = 91,500; SRIRA 600×74 = 44,400; U401K 700×330 = 231,000; U401R 900×72 = 64,800; BANK 25,000
     → 965,500. 529s: 150×330 + 90×330 = 79,200. Home 650,000 less a 225,000 mortgage = 425,000 of equity. */
  let n = E.netWorth();
  near(n.invest, 965500);
  near(n.edu, 79200);
  near(n.equity, 425000);
  near(n.net, 965500 + 79200 + 425000);

  /* Add a custodial account (left out) and an underwater rental (still counted, negative equity). */
  const D = JSON.parse(JSON.stringify(E.SAMPLE));
  D.accounts.push({ code: 'UT', name: 'Riley UTMA', owner: 'Riley', type: 'UTMA / UGMA', include: 'Yes' });
  D.portfolio.push({ account: 'UT', ticker: 'VTI', shares: 10, cost: 3000, price: 330 });
  D.realEstate.push({ name: 'Condo', use: 'Rental', value: '$180,000', mortgage: '$195,000', rate: '3%', payment: 900, payoff: 2045 });
  E.loadData(D);
  n = E.netWorth();
  near(n.kid, 3300);
  near(n.realEstate, 650000 + 180000);
  near(n.mortgages, 225000 + 195000);
  near(n.net, 965500 + 79200 + (830000 - 420000));
  assert.equal(n.property[1].rate, 0.03);

  /* No Real Estate tab at all: net worth is just the holdings. */
  delete D.realEstate;
  E.loadData(D);
  near(E.netWorth().net, 965500 + 79200);
});

test('mortgage interest: amortised from the Real Estate tab, $750k limit, payoff, Profile fallback', () => {
  const E = engine();
  const load = (re, extra) => { const D = JSON.parse(JSON.stringify(E.SAMPLE)); D.realEstate = re; Object.assign(D.profile, extra || {}); E.loadData(D); };
  const Y = E.NOW_YEAR;
  /* Sample home: $225,000 at 6.25%, $2,100 a month. Closed form: balance after k payments
     B_k = B(1+i)^k − P((1+i)^k − 1)/i, and a year's interest = 12P − (principal repaid). */
  const B = 225000, P = 2100, i = .0625 / 12;
  const Bk = k => B * Math.pow(1 + i, k) - P * (Math.pow(1 + i, k) - 1) / i;
  E.loadData(E.SAMPLE);
  near(E.mortgageIntFor(Y), 12 * P - (B - Bk(12)), 0.01);
  near(E.mortgageIntFor(Y + 1), 12 * P - (Bk(12) - Bk(24)), 0.01);

  /* $1,000,000 at 6% with a $5,000 payment is interest-only: $60,000 a year on a $1M average balance.
     Deductible share is 750,000 / 1,000,000, so $45,000 ($22,500 married filing separately). */
  load([{ name: 'Home', use: 'Primary home', value: 1500000, mortgage: 1000000, rate: '6%', payment: 5000 }]);
  near(E.mortgageIntFor(Y), 45000, 0.01);
  near(E.mortgageIntFor(Y, 'mfs'), 22500, 0.01);

  /* $10,000 at 12% (1% a month), $5,000 a month: interest 100, then 51 on 5,100, then 1.51 on 151, and it's paid off. */
  load([{ name: 'Home', use: 'Primary home', value: 400000, mortgage: 10000, rate: '12%', payment: 5000 }]);
  near(E.mortgageIntFor(Y), 100 + 51 + 1.51, 0.01);
  assert.equal(E.mortgageIntFor(Y + 1), 0);

  /* A paid-off home on the tab means no interest, even with a Profile figure. */
  load([{ name: 'Home', use: 'Primary home', value: 500000, mortgage: 0 }], { mortgageInt: 14000 });
  assert.equal(E.mortgageIntFor(Y), 0);
  /* Only a rental on the tab: its interest is not itemized, so the Profile figure is used every year. */
  load([{ name: 'Condo', use: 'Rental', value: 300000, mortgage: 200000, rate: '5%', payment: 1500 }], { mortgageInt: 14000 });
  assert.equal(E.mortgageIntFor(Y), 14000);
  assert.equal(E.mortgageIntFor(Y + 20), 14000);
});

test('Virginia itemizes when the federal return does; Pease limit above $399,200 AGI', () => {
  const E = engine();
  const R = it => base({ state: 'VA', wages: 200000, itemized: it });
  /* Federal itemizes (SALT ≈ 17k + 30k mortgage + 4k charity > 32,200). Virginia: 7,000 + 30,000 + 4,000 = 41,000;
     the income tax on Line 5a comes straight back out on Line 18. TI = 200,000 − 41,000 − 1,860 exemptions. */
  let r = E.returnFor(R({ propertyTax: 7000, mortgageInt: 30000, charity: 4000 }), 2026, 0);
  assert.equal(r.state.itemized, true);
  near(r.state.std, 41000);
  const ti = 200000 - 41000 - 1860, vaTax = 60 + 60 + 600 + (ti - 17000) * .0575;
  near(r.state.tax, vaTax);
  near(r.fed.salt, vaTax + 7000);                 /* the federal SALT line uses the lower, itemized Virginia tax */

  /* Nothing to itemize: both returns take the standard deduction ($17,500 joint in Virginia). */
  r = E.returnFor(R({}), 2026, 0);
  assert.ok(!r.state.itemized);
  near(r.state.std, 17500);

  /* AGI $600,000. Federal SALT cap = 40,400 − 30% × (600,000 − 505,000) = 11,900, so Line 5a = 11,900
     (Virginia tax is far above it). Total = 11,900 + 10,000 + 40,000 + 20,000 = 81,900.
     Pease cut = lesser of 3% × (600,000 − 399,200) = 6,024 and 80% × 81,900. Limited = 75,876.
     Line 18 = 11,900 × 75,876 / 81,900. */
  r = E.returnFor(base({ state: 'VA', wages: 600000, itemized: { propertyTax: 10000, mortgageInt: 40000, charity: 20000 } }), 2026, 0);
  near(r.state.vaItem.reduction, 6024);
  near(r.state.std, 75876 - 11900 * 75876 / 81900);
});

test('book attribution: price effect at old share counts, trades as flows, the two add to the change', () => {
  const E = engine();
  const prev = [
    { acct: 'JB', t: 'VTI',   sh: 100,   px: 300, c: 'US' },
    { acct: 'JB', t: 'VMFXX', sh: 20000, px: 1,   c: 'Cash' },
    { acct: 'JB', t: 'BND',   sh: 50,    px: 70,  c: 'USBond' }
  ];
  const now = [
    { acct: 'JB', t: 'VTI',   sh: 120,   px: 330, c: 'US' },     /* +10% and 20 shares bought */
    { acct: 'JB', t: 'VMFXX', sh: 13400, px: 1,   c: 'Cash' },   /* 6,600 spent on those shares */
    { acct: 'IRA', t: 'VXUS', sh: 10,    px: 70,  c: 'Intl' }    /* arrived by transfer; BND sold */
  ];
  const A = E.bookAttribution(prev, now);
  /* Before: 30,000 + 20,000 + 3,500 = 53,500. After: 39,600 + 13,400 + 700 = 53,700.
     Price: VTI 100 × 30 = 3,000; cash and new names move nothing.
     Trades: VTI 20 × 330 = 6,600; VMFXX −6,600; VXUS +700; BND −3,500 → −2,800.
     3,000 − 2,800 = 200 = 53,700 − 53,500. Ex-cash return on names held throughout: VTI only, 33,000 / 30,000 − 1. */
  near(A.t0, 53500); near(A.t1, 53700);
  near(A.price, 3000); near(A.trade, -2800);
  near(A.price + A.trade, A.t1 - A.t0);
  near(A.exCash, 0.10, 1e-9);
  assert.equal(A.added.map(x => x.t).join(), 'VXUS');
  assert.equal(A.sold.map(x => x.t).join(), 'BND');
  /* the same ticker in two accounts is two positions */
  const B = E.bookAttribution([{ acct: 'A', t: 'VTI', sh: 1, px: 100, c: 'US' }], [{ acct: 'B', t: 'VTI', sh: 1, px: 100, c: 'US' }]);
  assert.equal(B.added.length, 1); assert.equal(B.sold.length, 1);
});

test('municipal bond interest: federal-free, other states\' bonds taxed by the state, own-state rules', () => {
  const E = engine();
  const st = (code, muni, muniIn) => E.returnFor(base({ state: code, wages: 100000, muni, muniIn }), 2026, 0);
  const d = (code, muniIn) => { const a = st(code, 0, 0), b = st(code, 2000, muniIn);
    assert.equal(b.fed.total, a.fed.total, code + ': federal unchanged');      /* no Social Security here, so §86 doesn't bite */
    return b.state.total - a.state.total; };
  /* Virginia top rate 5.75%: $2,000 from other states' bonds adds 2,000 × 5.75% = $115; Virginia's own bonds add nothing. */
  near(d('VA', 0), 115);
  near(d('VA', 2000), 0);
  /* Illinois taxes its own munis too: 2,000 × 4.95% = $99 either way. */
  near(d('IL', 2000), 99);
  near(d('IL', 0), 99);
  /* DC taxes no municipal interest; Texas has no income tax. */
  near(d('DC', 0), 0);
  near(d('TX', 0), 0);
});

test('municipal bonds on the Portfolio tab: the two new asset classes, known funds, in-state only while you live there', () => {
  const E = engine();
  const D = JSON.parse(JSON.stringify(E.SAMPLE));
  D.portfolio = D.portfolio.filter(r => r.ticker !== 'VTEB').concat([
    { account: 'JB', ticker: 'VTEB', shares: 800, cost: 40000, price: 50, div: 1200, assetClass: 'Municipal bonds' },
    { account: 'JB', ticker: 'XYZVA', shares: 100, cost: 10000, price: 100, div: 400, assetClass: 'Municipal bonds (my state)' },
    { account: 'JB', ticker: 'FMB', shares: 100, cost: 5000, price: 50, div: 150 }
  ]);
  E.loadData(D);
  const B = t => E.buildBook(D).find(r => r.t === t);
  assert.equal(B('VTEB').c, 'USBond'); assert.equal(B('VTEB').muni, true); assert.equal(B('VTEB').muniIn, false);
  assert.equal(B('XYZVA').c, 'USBond'); assert.equal(B('XYZVA').muni, true); assert.equal(B('XYZVA').muniIn, true);
  assert.equal(B('FMB').c, 'USBond'); assert.equal(B('FMB').muni, true);         /* was filed as U.S. equity before */
  /* The sample lives in Virginia and moves to Texas in 2036. The in-state share of muni income is
     400 / (1,200 + 400 + 150) of it while in Virginia, and nothing after the move. */
  const P = E.project();
  const r0 = P.rows.find(r => r.y === 2030), r1 = P.rows.find(r => r.y === 2037);
  assert.ok(r0.muni > 0);
  near(r0.muniIn / r0.muni, 400 / 1750, 1e-9);
  assert.equal(r1.muniIn, 0);
  assert.ok(r1.muni > 0);
});

test('seat and fleet change: to Captain, to First Officer, or fleet only, from January of the change year', () => {
  const E = engine();
  /* Hired 1 Jan 2010, so longevity step 12 from 2021 on; no raise, so the 2026 table rates apply as printed.
     85 credit hours a month = 1,020 a year. */
  const p = { doh: '2010-01-01', hours: 85, raise: 0, seat: 'CA', fleet: 'A319/A320' };
  /* Captain A319/A320 moving to 787 First Officer in 2028: $388.27 (NB Captain, step 12) until then, $330.44 after. */
  const down = Object.assign({}, p, { upgradeYear: 2028, changeSeat: 'FO', upgradeFleet: '787' });
  near(E.ualYearPay(2027, down).rate, 388.27);
  near(E.ualYearPay(2028, down).rate, 330.44);
  near(E.ualYearPay(2028, down).pay, 330.44 * 1020);
  assert.equal(E.ualYearPay(2028, down).seat, 'FO');
  /* Captain changing fleet only (A319/A320 → 787, still Captain) in 2029: $483.74 from then. */
  near(E.ualYearPay(2029, Object.assign({}, p, { upgradeYear: 2029, changeSeat: 'CA', upgradeFleet: '787' })).rate, 483.74);
  /* First Officer with no seat on the Profile (older sheets): the change year still means an upgrade to Captain. */
  const fo = Object.assign({}, p, { seat: 'FO', upgradeYear: 2030 });
  near(E.ualYearPay(2029, fo).rate, 265.19);
  near(E.ualYearPay(2030, fo).rate, 388.27);
  /* From the Profile: the new question reads Captain / First Officer; blank keeps the old meaning. */
  const D = JSON.parse(JSON.stringify(E.SAMPLE));
  Object.assign(D.profile, { ualSeat: 'Captain', ualUpgradeYear: 2031, ualChangeSeat: 'First Officer', ualUpgradeFleet: '787' });
  E.loadData(D);
  assert.equal(E.HH.ual.changeSeat, 'FO');
  assert.equal(E.S.upgradeYear, 2031);                 /* a Captain's change now reaches the plan (it used to be ignored) */
  delete D.profile.ualChangeSeat; D.profile.ualSeat = 'First Officer';
  E.loadData(D);
  assert.equal(E.HH.ual.changeSeat, 'CA');
});

test('career levers: seat and fleet after the change come from the levers, not just the Profile', () => {
  const E = engine();
  E.loadData(E.SAMPLE);
  /* Sample: First Officer A319/A320, upgrade to Captain (same fleet) in 2030. The levers start from that. */
  assert.equal(E.S.changeSeat, 'CA'); assert.equal(E.S.changeFleet, 'A319/A320');
  const at = y => E.project().rows.find(r => r.y === y);
  const before = at(2032);
  assert.equal(before.seat, 'CA'); assert.equal(before.fleet, 'A319/A320');
  /* Move the levers to a 787 First Officer seat from 2030: the 2032 row follows, at the 787 FO rate for that year. */
  E.S.changeSeat = 'FO'; E.S.changeFleet = '787';
  const after = at(2032);
  assert.equal(after.seat, 'FO'); assert.equal(after.fleet, '787');
  const expect = E.ualYearPay(2032, Object.assign({}, E.HH.ual, { raise: E.S.raise, upgradeYear: 2030, changeSeat: 'FO', upgradeFleet: '787' }));
  near(after.rate, expect.rate);
  assert.ok(after.rate < before.rate);                 /* a 787 First Officer earns less than an A320 Captain */
  /* Before the change year nothing moves. */
  near(at(2028).rate, E.ualYearPay(2028, Object.assign({}, E.HH.ual, { raise: E.S.raise, upgradeYear: 2030 })).rate);
});

test('airline pay typed in replaces the projection for that year only, and flows into the 401(k) and AGI', () => {
  const E = engine();
  E.loadData(E.SAMPLE);
  const at = (P, y) => P.rows.find(r => r.y === y);
  const before = E.project();
  const proj27 = at(before, 2027).united;
  E.PAY_OVER[2027] = 150000;
  const after = E.project();
  const r = at(after, 2027);
  assert.equal(r.united, 150000);
  assert.equal(r.payOver, true);
  near(r.unitedProj, proj27);                          /* the projection is still shown beside it */
  /* Sample company contribution is 18% of pay: 0.18 × 150,000 = 27,000, well under the 2027 limits */
  near(r.k401.er, 27000);
  /* Pre-tax deferral is a fixed dollar amount, so AGI moves by exactly the pay difference */
  near(r.fed.agi - at(before, 2027).fed.agi, 150000 - proj27, 1);
  /* Other years are untouched */
  near(at(after, 2028).united, at(before, 2028).united);
  near(at(after, 2026).united, at(before, 2026).united);
  /* Days away scales the projection but never a typed figure */
  E.S.days = E.HH.ual.days * 2;
  const wide = E.project();
  assert.equal(at(wide, 2027).united, 150000);
  near(at(wide, 2028).united, 2 * at(before, 2028).united);
  /* A figure for a year after the last year flying is ignored: no pay that year */
  E.S.days = E.HH.ual.days;
  const off = E.S.lastFly + 1;
  E.PAY_OVER[off] = 99000;
  assert.equal(at(E.project(), off).united, 0);
  /* Cleared, the projection comes back */
  delete E.PAY_OVER[2027];
  near(at(E.project(), 2027).united, proj27);
});

test('per diem: days away × 24 × 0.82 × $3.15 a month, tax-free cash on top of pay, and on top of a typed-in figure', () => {
  const E = engine();
  E.loadData(E.SAMPLE);
  /* 15 days a month: 15 × 24 = 360 hours × 0.82 = 295.2 × $3.15 = $929.88 a month, × 12 = $11,158.56 a year */
  near(E.ualPerDiem(15), 11158.56, 0.01);
  const at = (P, y) => P.rows.find(r => r.y === y);
  const d = E.HH.ual.days;
  const base = E.project(), r = at(base, 2028);
  near(r.perDiem, d * 24 * 0.82 * 3.15 * 12, 0.01);
  /* Not on the W-2: with per diem switched off the year's AGI and tax are the same, and the first year's
     saving is exactly one year of per diem smaller (2026: Profile days; nothing earlier to compound). */
  const rate = E.HH.ual.perDiemRate; E.HH.ual.perDiemRate = 0;
  const none = E.project(); E.HH.ual.perDiemRate = rate;
  near(at(none, 2026).fed.agi, at(base, 2026).fed.agi, 0.01);
  near(at(none, 2026).tax, at(base, 2026).tax, 0.01);
  near(at(base, 2026).flow - at(none, 2026).flow, d * 24 * 0.82 * 3.15 * 12, 1);
  /* Days lever: 2 more days a month adds 2 × 24 × 0.82 × 3.15 × 12 = $1,487.81 a year from next year on */
  E.S.days = d + 2;
  near(at(E.project(), 2028).perDiem - r.perDiem, 1487.808, 0.01);
  E.S.days = d;
  /* A typed-in pay figure keeps the per diem */
  E.PAY_OVER[2028] = 150000;
  const o = at(E.project(), 2028);
  assert.equal(o.united, 150000);
  near(o.perDiem, r.perDiem, 0.01);
  delete E.PAY_OVER[2028];
  /* The Profile tab's rate replaces $3.15: at $3.50, 15 days = 15 x 24 x 0.82 x 3.50 x 12 = $12,398.40 a year */
  near(E.ualPerDiem(15, 3.5), 12398.40, 0.01);
  const D2 = JSON.parse(JSON.stringify(E.SAMPLE)); D2.profile.ualPerDiemRate = '$3.50';
  E.loadData(D2);
  near(at(E.project(), 2028).perDiem, E.HH.ual.days * 24 * 0.82 * 3.50 * 12, 0.01);
  D2.profile.ualPerDiemRate = ''; E.loadData(D2);      /* blank on the sheet: $3.15 */
  near(at(E.project(), 2028).perDiem, E.HH.ual.days * 24 * 0.82 * 3.15 * 12, 0.01);
  E.loadData(E.SAMPLE);
  /* No per diem after the last year flying */
  assert.equal(at(base, E.S.lastFly + 1).perDiem, 0);
});

test('every page builds', () => {
  for (const s of sites()) assert.ok(assemble(s).length > 10000, s);
});

test('links between pages carry the build fingerprint, so phones never show a stale page', () => {
  const v = pagesVersion();
  assert.match(v, /^[0-9a-f]{10}$/);
  for (const s of sites()) {
    const html = assemble(s, v);
    assert.ok(!html.includes('@@V@@'), s + ' has an unstamped link');
    /* every link to another page (static href or the shared header's list) is versioned */
    const bare = html.match(/["']\.\.\/(app|montecarlo|stay-or-go|tax)\/["']/g);
    assert.equal(bare, null, s + ' links without ?v=: ' + bare);
  }
  assert.ok(assemble('app', v).includes('../stay-or-go/?v=' + v));
});

/* ---------- 2027 tables (Rev. Proc. 2026-35, Notice 2026-66, state laws effective 2027) ---------- */
test('federal MFJ 2027: Rev. Proc. 2026-35 brackets, $33,200 standard deduction, $2,300 child credit', () => {
  const E = engine();
  const f = E.fedTax(base({ wages: 200000, kids17: 2 }), 2027, 0, 0);
  /* TI = 200,000 - 33,200 = 166,800. 10% of 25,600 + 12% of (104,050 - 25,600) + 22% of (166,800 - 104,050) */
  const hand = 2560 + 9414 + 0.22 * 62750;
  near(f.ordTax, hand);
  near(f.total, hand - 2 * 2300);
  /* a 2026 year still uses the 2026 table as published, even with an inflation lever */
  near(E.fedTax(base({ wages: 200000 }), 2026, .05, 0).ti, 200000 - 32200);
});

test('2027 refundable child credit is $1,800 a child', () => {
  const E = engine();
  const f = E.fedTax(base({ wages: 40000, kids17: 3 }), 2027, 0, 0);
  /* TI 6,800, tax 680; credit 6,900: 680 against tax, then refundable min(6,220, 3 x 1,800) */
  near(f.total, 680 - 680 - 5400);
});

test('2027 SALT cap $40,804 shrinks 30% of MAGI over $510,050; 2028 is 1% higher', () => {
  const E = engine();
  near(E.fedTax(base({ wages: 610050, itemized: { propertyTax: 50000 } }), 2027, 0, 30000).saltCap, 40804 - .30 * 100000);
  near(E.fedTax(base({ wages: 300000, itemized: { propertyTax: 50000 } }), 2028, .05, 30000).saltCap, 40804 * 1.01);
  near(E.fedTax(base({ wages: 300000, itemized: { propertyTax: 50000 } }), 2030, 0, 30000).saltCap, 10000);
});

test('§415(c) 2027: $75,000 limit, $375,000 pay cap', () => {
  const E = engine();
  E.loadData(E.SAMPLE);
  const P = E.plan401(2027, 450000);
  /* 18% of 375,000 = 67,500 under $75,000; 18% of 450,000 = 81,000, so 13,500 is cash */
  near(P.er, 67500);
  near(P.mbca, 81000 - 67500);
  assert.equal(P.L.g402, 25500);
});

test('Colorado 2027: Amendment 87 graduated rates on federal taxable income, thresholds not indexed', () => {
  const E = engine();
  const R = base({ wages: 300000, state: 'CO' });
  /* 2026: flat 4.4% on 300,000 - 32,200 */
  near(E.returnFor(R, 2026, 0).state.tax, .044 * (300000 - 32200));
  /* 2027: TI 266,800 -> 3.7% of 25,000 + 4.2% of 75,000 + 4.4% of 166,800 */
  near(E.returnFor(R, 2027, 0).state.tax, 925 + 3150 + .044 * 166800);
  /* 2028 at 3% inflation: federal deduction floor(33,200 x 1.03 / 50) x 50 = 34,150; Colorado brackets stay put */
  near(E.returnFor(R, 2028, .03).state.tax, 925 + 3150 + .044 * (300000 - 34150 - 100000));
  /* above $1M the 8.4% rate applies */
  const hi = E.returnFor(base({ wages: 1233200, state: 'CO' }), 2027, 0).state;
  near(hi.tax, 925 + 3150 + 17600 + 18500 + 19750 + .084 * 200000);
});

test('2027 state rate changes: North Carolina 3.49%, Mississippi 3.75%, Indiana 2.9%, Montana and Nebraska tops', () => {
  const E = engine();
  near(E.stateTax('NC', base({ wages: 100000 }), 2027, 0).tax, .0349 * (100000 - 25500));
  near(E.stateTax('NC', base({ wages: 100000 }), 2026, 0).tax, .0399 * (100000 - 25500));
  near(E.stateTax('NC', base({ wages: 100000 }), 2030, 0).tax, .0324 * (100000 - 25500));
  near(E.stateTax('MS', base({ wages: 100000 }), 2027, 0).tax, .0375 * (100000 - 4600 - 12000 - 10000));
  near(E.stateTax('IN', base({ wages: 100000, localRate: 0 }), 2027, 0).tax, .029 * (100000 - 2000));
  /* Montana starts from federal taxable income: 300,000 - 33,200 = 266,800 */
  near(E.returnFor(base({ wages: 300000, state: 'MT' }), 2027, 0).state.tax, .047 * 130000 + .054 * (266800 - 130000));
  near(E.stateTax('NE', base({ wages: 200000 }), 2027, 0).tax,
    .0246 * 8250 + .0351 * (49530 - 8250) + .0399 * (200000 - 17700 - 49530) - 352);
  /* Georgia 4.99% from 2026 (HB 463) */
  near(E.stateTax('GA', base({ wages: 100000 }), 2026, 0).tax, .0499 * (100000 - 24000));
});

test('Rhode Island millionaire surtax: 1% in 2027, 3% from 2029', () => {
  const E = engine();
  const ti = 2000000 - 22400 - 10500;
  const core = .0375 * 82050 + .0475 * (186450 - 82050) + .0599 * (1000000 - 186450);
  near(E.stateTax('RI', base({ wages: 2000000 }), 2027, 0).tax, core + .0699 * (ti - 1000000));
  near(E.stateTax('RI', base({ wages: 2000000 }), 2029, 0).tax, core + .0899 * (ti - 1000000));
  near(E.stateTax('RI', base({ wages: 2000000 }), 2026, 0).tax, core + .0599 * (ti - 1000000));
});

test('version stamp: date version and build id, shown on the More page', () => {
  assert.equal(buildStamp('7842b183e1', '2026-12-04'), 'CIO Pilots v2026.12.04 (build 7842b183e1)');
  const html = assemble('app', 'abc123def0', buildStamp('abc123def0', '2027-01-15'));
  assert.ok(html.includes('>CIO Pilots v2027.01.15 (build abc123def0)</button>'));
  assert.ok(!html.includes('@@STAMP@@'));
});

test('Monte Carlo band carries the 5th, 45th, 55th and 95th percentiles, in order', () => {
  const E = engine();
  /* With no volatility every path is the same: v1 = (100,000 × e^(er) − 1,000), v2 = (v1 × e^(er) − 1,000).
     er 5%: e^.05 = 1.05127110; v1 = 105,127.11 − 1,000 = 104,127.11; v2 = 104,127.11 × 1.05127110 = 109,465.82, − 1,000 = 108,465.82 */
  const flat = E.mcPaths({ tot: 100000, er: 0.05, vol: 0, draws: [1000, 1000], paths: 50, seed: 1 });
  for (const k of ['p5', 'p45', 'med', 'p55', 'p95']) { near(flat.band[1][k], 104127.11, 0.01); near(flat.band[2][k], 108465.82, 0.01); }
  /* With volatility the band is ordered, and widens with time */
  const r = E.mcPaths({ tot: 1e6, er: 0.06, vol: 0.15, draws: Array(20).fill(0), paths: 2000, seed: 7 });
  r.band.slice(1).forEach(b => assert.ok(b.p5 < b.p10 && b.p10 < b.p45 && b.p45 < b.med && b.med < b.p55 && b.p55 < b.p90 && b.p90 < b.p95));
  assert.ok(r.band[20].p95 - r.band[20].p5 > r.band[5].p95 - r.band[5].p5);
});

test('compare another state: a pension in Arizona beside Texas, the year and every year of the plan', () => {
  const E = engine();
  /* Single, 70, a $60,000 pension, living in Texas (no income tax). Arizona: flat 2.5%, standard deduction $8,350 single
     in 2026, taxes private pensions. 2026: taxable 60,000 - 8,350 = 51,650; tax 2.5% x 51,650 = 1,291.25.
     2027 at 2% inflation: deduction 8,350 x 1.02 = 8,517; taxable 51,483; tax 1,287.075. */
  const taxIn = base({ status: 'single', ages: [70], pension: 60000, state: 'TX' });
  const tx = { code: 'TX', name: 'Texas', ti: 0, tax: 0, local: 0, total: 0 };
  const r26 = { y: 2026, taxIn, state: tx }, r27 = { y: 2027, taxIn, state: Object.assign({}, tx, { total: 600 }) };
  const C = E.stateCompare(r26, 'AZ', 0.02);
  assert.equal(C.mine.name, 'Texas'); assert.equal(C.mine.total, 0);
  assert.equal(C.other.name, 'Arizona');
  near(C.other.ti, 51650, 0.01); near(C.other.total, 1291.25, 0.01); near(C.diff, 1291.25, 0.01);
  /* every year in today's $: each year over 1.02^(year - this year) */
  const d = y => Math.pow(1.02, Math.max(0, y - E.NOW_YEAR));
  const L = E.stateOverPlan([r26, r27], 'AZ', 0.02);
  near(L.mine, 600 / d(2027), 0.01);
  near(L.other, 1291.25 / d(2026) + 1287.075 / d(2027), 0.01);
  near(L.diff, L.other - L.mine, 1e-9);
  assert.deepEqual([L.from, L.to], [2026, 2027]);
  /* the picker: every state but yours (50 of 51 with DC), by name; opens on Florida, Texas for a Floridian, the move if any */
  const ch = E.compareChoices(r26, 'TX', 0.02);
  assert.equal(ch.length, 50); assert.ok(!ch.some(c => c.code === 'TX')); assert.equal(ch[0].name, 'Alabama');
  near(ch.find(c => c.code === 'AZ').tax, 1291.25, 0.01);
  assert.equal(E.defaultCompare('TX', 'TX'), 'FL');
  assert.equal(E.defaultCompare('FL', null), 'TX');
  assert.equal(E.defaultCompare('VA', 'TN'), 'TN');
});
