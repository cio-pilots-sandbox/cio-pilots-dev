/* A fictional pilot household, so every page works before a sheet is linked. None of these
   figures belong to a real person. The same rows ship as the example rows in the CIO Sheet. */
var SAMPLE = {
  version: 1, asOf: "2026-11-27", sample: true,
  profile: {
    name:"Alex", birthYear:1984, spouse:"Yes", spouseName:"Jordan", spouseBirthYear:1985, filingStatus:"Married filing jointly",
    state:"Virginia", retireState:"Texas", retireStateYear:2036, lifeYou:95, lifeSpouse:95,
    ualSeat:"FO", ualFleet:"A319/A320", ualDoh:"2022-06-15", ualHours:85, ualDays:16, ualPerDiemRate:3.15, ualUpgradeYear:2030, ualChangeSeat:"Captain", ualUpgradeFleet:"A319/A320",
    ualRaise:"2.5%", ualLastYear:2040, er401k:"18%", preTax401k:0, roth401k:24500, afterTax401k:20000, erRoth:"No",
    milRetired:"Yes", milMonthly:4200, milStartAge:0, sbp:"Yes", vaMonthly:1100,
    ssYou:3200, ssClaimYou:67, ssSpouse:1600, ssClaimSpouse:67,
    spending:150000, cashFloor:60000, inflation:"2.5%", cola:"2.5%", equityReturn:"7%", cashYield:"3.5%", horizonYear:2040,
    propertyTax:7000, mortgageInt:14000, charity:4000, healthPre65:3000, legacyGoal:2000000, riskPolicy:"Growth"
  },
  accounts: [
    {code:"JB", name:"Joint brokerage (Vanguard)", owner:"Joint", type:"Joint taxable", include:"Yes"},
    {code:"YRIRA", name:"Alex Roth IRA", owner:"You", type:"Roth IRA", include:"Yes"},
    {code:"SRIRA", name:"Jordan Roth IRA", owner:"Spouse", type:"Roth IRA", include:"Yes"},
    {code:"U401K", name:"Airline 401(k) — pre-tax company money", owner:"You", type:"401(k) pre-tax", include:"Yes"},
    {code:"U401R", name:"Airline 401(k) — Roth + after-tax", owner:"You", type:"Roth 401(k)", include:"Yes"},
    {code:"BANK", name:"Savings", owner:"Joint", type:"Cash / bank", include:"Yes"},
    {code:"K1-529", name:"Riley 529", owner:"Riley", type:"529", include:"Yes"},
    {code:"K2-529", name:"Sam 529", owner:"Sam", type:"529", include:"Yes"}
  ],
  portfolio: [
    {account:"JB", ticker:"VTI", shares:900, cost:180000, price:330, div:3300},
    {account:"JB", ticker:"VXUS", shares:1200, cost:68000, price:72, div:2700},
    {account:"JB", ticker:"VTEB", shares:800, cost:40000, price:50.5, div:1200, assetClass:"Municipal bonds"},
    {account:"JB", ticker:"VMFXX", shares:85000, cost:85000, price:1, div:3000},
    {account:"YRIRA", ticker:"VOO", shares:150, cost:60000, price:610, div:1100},
    {account:"SRIRA", ticker:"BND", shares:600, cost:44000, price:74, div:1600},
    {account:"U401K", ticker:"VTI", shares:700, cost:180000, price:330, div:2600},
    {account:"U401R", ticker:"VXUS", shares:900, cost:58000, price:72, div:2000},
    {account:"BANK", ticker:"CASH", shares:25000, cost:25000, price:1, div:0},
    {account:"K1-529", ticker:"VTI", shares:150, cost:35000, price:330, div:550},
    {account:"K2-529", ticker:"VTI", shares:90, cost:22000, price:330, div:330}
  ],
  /* The book as it stood at the previous pull, so the sample pilot's Book tab has something to attribute:
     prices moved, $10,000 of cash bought 100 more VXUS, and the VOO in the Roth IRA arrived by transfer. */
  prior: { asOf: "2026-10-30", portfolio: [
    {account:"JB", ticker:"VTI", shares:900, price:318},
    {account:"JB", ticker:"VXUS", shares:1100, price:73.5},
    {account:"JB", ticker:"VTEB", shares:800, price:50.2},
    {account:"JB", ticker:"VMFXX", shares:95000, price:1},
    {account:"SRIRA", ticker:"BND", shares:600, price:74.6},
    {account:"U401K", ticker:"VTI", shares:690, price:318},
    {account:"U401R", ticker:"VXUS", shares:900, price:73.5},
    {account:"BANK", ticker:"CASH", shares:25000, price:1},
    {account:"K1-529", ticker:"VTI", shares:150, price:318},
    {account:"K2-529", ticker:"VTI", shares:90, price:318}
  ]},
  income: [
    {name:"Jordan, teacher", owner:"Spouse", type:"W-2 wages", amount:62000, start:2026, end:2040, growth:"2%"},
    {name:"Alex, part-time sim instructor", owner:"You", type:"W-2 wages", amount:40000, start:2041, end:2046, growth:"2.5%"}
  ],
  dependents: [
    {name:"Riley", birthYear:2015, c529:6000, bal529:49500, balUtma:0, collegeCost:35000, collegeStart:2033, collegeYears:4},
    {name:"Sam", birthYear:2018, c529:6000, bal529:29700, balUtma:0, collegeCost:35000, collegeStart:2036, collegeYears:4}
  ],
  goals: [
    {name:"Replace car", year:2028, amount:45000, source:"Portfolio", years:1, inflate:"Yes"},
    {name:"Kitchen remodel", year:2030, amount:60000, source:"Cash", years:1, inflate:"Yes"}
  ],
  realEstate: [
    {name:"Home", owner:"Joint", use:"Primary home", value:650000, mortgage:225000, rate:"6.25%", payment:2100, payoff:2049}
  ],
  divCalendar: {
    version:1, asOf:"2026-11-27",
    payers:[
      {t:"VTI", name:"Vanguard Total Stock Market", type:"ETF", tax:"Qualified", months:"Mar Jun Sep Dec", sh:1840, rate:3.67, annual:6753, taxable:3300, utma:0, sheltered:3453},
      {t:"VXUS", name:"Vanguard Total International", type:"ETF", tax:"Qualified", months:"Mar Jun Sep Dec", sh:2100, rate:2.24, annual:4704, taxable:2700, utma:0, sheltered:2004},
      {t:"VTEB", name:"Vanguard Tax-Exempt Bond", type:"ETF", tax:"Federal tax-exempt", months:"Monthly", sh:800, rate:1.5, annual:1200, taxable:1200, utma:0, sheltered:0},
      {t:"VMFXX", name:"Vanguard Federal Money Market", type:"Money market", tax:"Ordinary", months:"Monthly", sh:85000, rate:.035, annual:3000, taxable:3000, utma:0, sheltered:0},
      {t:"VOO", name:"Vanguard S&P 500", type:"ETF", tax:"Qualified", months:"Mar Jun Sep Dec", sh:150, rate:7.33, annual:1100, taxable:0, utma:0, sheltered:1100},
      {t:"BND", name:"Vanguard Total Bond Market", type:"ETF", tax:"Ordinary", months:"Monthly", sh:600, rate:2.67, annual:1600, taxable:0, utma:0, sheltered:1600}
    ],
    receipts:[]
  }
};
