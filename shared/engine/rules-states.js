/* ===================== STATE TAX RULES — all 50 states and DC =====================
   Tax year 2026. Rates, brackets, standard deductions and personal exemptions: Tax Foundation,
   "State Individual Income Tax Rates and Brackets, 2026" (data as of Feb 11, 2026), checked against
   state statutes where noted. Military retired pay: MOAA State Report Card and state revenue
   departments. 529 deductions and credits: Saving for College and state plan sites.

   This is a planning model, not a return. Every state starts from federal AGI and applies the
   adjustments a pilot is most likely to have: military retired pay, Social Security, 529
   contributions, the standard deduction, exemptions and the brackets. Each state's `v` (verify) list
   names the figures most likely to move during the year — check them before you file.

   Encoding
     t    none | flat | grad
     b    brackets {s:[[from, rate],...], m:[[from, rate],...]}   ("m" omitted = same as single)
     std  [single, mfj]  |  "fed" (federal standard deduction)  |  "fed0" (state starts from federal taxable income)
     stdCr  true when the standard deduction is a credit (dollar amounts are the credit)
     ex   [single, mfj, per dependent] personal exemptions;  exCr true when they are credits
     mil  military retired pay: {k:"full"} | {k:"cap", cap, cap55, cap65 ...} | {k:"pct", pct} | {k:"tax"}
     ss   Social Security: "exempt" | "fed" (taxed as on the federal return, see note)
     p529 {s, m: contribution caps (m = joint return total, or per beneficiary when per:"ben"), per:"ben"|"tp"|"ret"|"acct",
          cr:true for a credit worth rate x the capped contribution, all:true = full contribution, agi: no benefit above}
     cc   state child credit a pilot household can actually get {amt, age (under), phase:{m,s}, step}
     local average local income tax rate the model adds (only where it is levied statewide)
     sched {year: {fields}} enacted changes from a later tax year; from that year the fields replace the
          ones above (see stateRules). fixed:true = the bracket thresholds are set in law and do not index.

   2027 changes in sched (checked December 2026): Colorado Amendment 87 graduated tax (2026 Blue Book);
   Hawaii Act 46 (2024) 2027 brackets as modified by Act 24 (2026); Indiana HB 1001 (2023); Mississippi
   HB 1 (2025); Montana HB 337 (2025, Department of Revenue); Nebraska LB 754 (2023); New York Tax Law
   §601(a)(1)(viii); North Carolina S.L. 2026-41; Rhode Island FY2027 budget millionaire surtax.
   Other states keep their 2026 figures, indexed by the inflation lever, until the 2027 tables are out.
*/
var STATE_YEAR = 2026;
var STATES = {
AL:{n:"Alabama",t:"grad",b:{s:[[0,.02],[500,.04],[3000,.05]],m:[[0,.02],[1000,.04],[6000,.05]]},std:[3000,8500],ex:[1500,3000,1000],
  mil:{k:"full"},ss:"exempt",p529:{s:5000,m:10000,per:"tp"},fedDed:true,
  note:"Federal income tax paid is deductible. Standard deduction phases down as AGI rises (shown at the floor). Local occupational taxes in some cities.",v:["standard deduction phase-down"]},
AK:{n:"Alaska",t:"none",mil:{k:"na"},ss:"exempt",note:"No individual income tax."},
AZ:{n:"Arizona",t:"flat",b:{s:[[0,.025]]},std:[8350,16700],ex:[0,0,100],exCr:true,
  mil:{k:"full"},ss:"exempt",p529:{s:2000,m:4000,per:"ret"},
  note:"Standard deduction follows pre-OBBBA federal conformity. $100 credit per dependent under 17.",v:["federal conformity of the standard deduction"]},
AR:{n:"Arkansas",t:"grad",b:{s:[[0,.02],[4600,.039]]},std:[2470,4940],ex:[29,58,29],exCr:true,
  mil:{k:"full"},ss:"exempt",p529:{s:5000,m:10000,per:"ben"},note:"Military retired pay exempt from 2023."},
CA:{n:"California",t:"grad",b:{s:[[0,.01],[11079,.02],[26264,.04],[41452,.06],[57542,.08],[72724,.093],[371479,.103],[445771,.113],[742953,.123],[1000000,.133]],
  m:[[0,.01],[22158,.02],[52528,.04],[82904,.06],[115084,.08],[145448,.093],[742958,.103],[891542,.113],[1000000,.123],[1485906,.133]]},std:[5540,11080],ex:[153,306,475],exCr:true,
  mil:{k:"cap",cap:20000,agi:{s:125000,m:250000},note:"Up to $20,000 excluded for 2025-2029 when AGI is under $125k single / $250k joint; above that, fully taxed."},
  ss:"exempt",p529:null,
  note:"Top rate includes the 1% Mental Health Services surcharge over $1M. Long-term gains are taxed as ordinary income. No 529 deduction.",v:["military exclusion income limits","dependent credit amount"]},
CO:{n:"Colorado",t:"flat",b:{s:[[0,.044]]},std:"fed0",
  mil:{k:"cap",cap:15000,cap55:20000,cap65:24000,note:"Under 55: up to $15,000 (military retirement subtraction). 55-64: $20,000; 65+: $24,000 (pension subtraction, shared with other pensions)."},
  ss:"exempt55",p529:{s:26200,m:39200,per:"ben"},
  note:"Starts from federal taxable income. Social Security is fully exempt from age 55. From 2027 a graduated tax (Amendment 87, approved Nov 2026): 3.7% to $25,000, 4.2% to $100,000, 4.4% to $500,000, 7.4% to $750,000, 7.9% to $1M, 8.4% above; thresholds not indexed.",
  v:["flat rate (TABOR temporary cuts)","529 cap indexes yearly","2027: Amendment 87 brackets assumed the same for joint and single returns (awaiting Department of Revenue guidance)"],
  sched:{2027:{t:"grad",fixed:true,b:{s:[[0,.037],[25000,.042],[100000,.044],[500000,.074],[750000,.079],[1000000,.084]]}}}},
CT:{n:"Connecticut",t:"grad",b:{s:[[0,.02],[10000,.045],[50000,.055],[100000,.06],[200000,.065],[250000,.069],[500000,.0699]],
  m:[[0,.02],[20000,.045],[100000,.055],[200000,.06],[400000,.065],[500000,.069],[1000000,.0699]]},std:[0,0],ex:[15000,24000,0],
  mil:{k:"full"},ss:"fed",ssNote:"Exempt below $75k single / $100k joint AGI; partly taxed above.",ssExempt:{s:75000,m:100000},
  p529:{s:5000,m:10000,per:"tp"},note:"Personal exemption phases out at higher incomes (not modeled), and a benefit recapture applies to high earners.",v:["exemption phase-out","recapture"]},
DE:{n:"Delaware",t:"grad",b:{s:[[0,0],[2000,.022],[5000,.039],[10000,.048],[20000,.052],[25000,.0555],[60000,.066]]},std:[3250,6500],ex:[110,220,110],exCr:true,
  mil:{k:"cap",cap:12500,note:"$12,500 exclusion under age 60; pension exclusion rules apply from 60."},ss:"exempt",
  p529:{s:1000,m:2000,per:"tp",agi:{s:100000,m:200000}},note:"Wilmington levies a 1.25% city wage tax (not modeled).",v:["military exclusion amount (pending legislation)"]},
DC:{muni:"none",n:"District of Columbia",t:"grad",b:{s:[[0,.04],[10000,.06],[40000,.065],[60000,.085],[250000,.0925],[500000,.0975],[1000000,.1075]]},std:"fed",
  mil:{k:"cap",cap:3000,age:62,note:"Taxed. Only the general $3,000 pension exclusion at age 62+."},ss:"exempt",p529:{s:4000,m:8000,per:"tp"},
  note:"Standard deduction follows the federal amount."},
FL:{n:"Florida",t:"none",mil:{k:"na"},ss:"exempt",note:"No individual income tax."},
GA:{n:"Georgia",t:"flat",b:{s:[[0,.0499]]},std:[12000,24000],ex:[0,0,4000],
  mil:{k:"cap",cap:65000,note:"Up to $65,000 excluded at any age from 2026 (was $17,500 under 62 plus $17,500 with earned income)."},
  ss:"exempt",p529:{s:4000,m:8000,per:"ben"},note:"4.99% from 2026 (HB 463, 2026). Further 0.125-point cuts toward 3.99% depend on revenue targets, so 2027 is modeled at 4.99%. The general retirement exclusion (65+) rises from $65,000 to $70,000 in 2027.",
  v:["2027 rate (a revenue-triggered cut to 4.865% is possible)","standard deduction raised by HB 463 (amount not confirmed)"]},
HI:{n:"Hawaii",t:"grad",b:{s:[[0,.014],[9600,.032],[14400,.055],[19200,.064],[24000,.068],[36000,.072],[48000,.076],[125000,.079],[175000,.0825],[225000,.09],[275000,.10],[325000,.11]],
  m:[[0,.014],[19200,.032],[28800,.055],[38400,.064],[48000,.068],[72000,.072],[96000,.076],[250000,.079],[350000,.0825],[450000,.09],[550000,.10],[650000,.11]]},std:[8000,16000],ex:[1144,2288,1144],
  mil:{k:"full"},ss:"exempt",p529:null,note:"Long-term gains capped at 7.25%. Standard deduction $8,000 / $16,000 for 2026-27 (Act 46). 2027 brackets from Act 46 with Act 24 (2026) cuts to the second and third rates and a 13% rate over $500,000 single / $1M joint. Brackets change again in 2029.",
  v:["2027 rates under Act 24 (2.5% and 5% bands, 13% top) not yet confirmed against the Department of Taxation's 2027 tables"],
  sched:{2027:{fixed:true,b:{s:[[0,.014],[14400,.025],[19200,.05],[24000,.064],[36000,.068],[48000,.072],[125000,.076],[175000,.079],[225000,.0825],[275000,.09],[325000,.10],[400000,.11],[500000,.13]],
    m:[[0,.014],[28800,.025],[38400,.05],[48000,.064],[72000,.068],[96000,.072],[250000,.076],[350000,.079],[450000,.0825],[550000,.09],[650000,.10],[800000,.11],[1000000,.13]]}}}},
ID:{n:"Idaho",t:"flat",b:{s:[[0,0],[4811,.053]],m:[[0,0],[9622,.053]]},std:"fed",
  mil:{k:"full",note:"Exempt from 2025 for retirees who are 62+, disabled, or file a federal return (2025 expansion)."},ss:"exempt",
  p529:{s:6000,m:12000,per:"tp"},cc:{amt:205,age:17,note:"$205 nonrefundable credit per qualifying child."},v:["military retirement eligibility rules"]},
IL:{muni:"all",n:"Illinois",t:"flat",b:{s:[[0,.0495]]},std:[0,0],ex:[2925,5850,2925],exAgi:{s:250000,m:500000},
  mil:{k:"full"},ss:"exempt",p529:{s:10000,m:20000,per:"tp"},note:"All retirement income (pensions, IRA/401k, Social Security) is exempt. No exemption above $250k/$500k AGI.",retireExempt:true},
IN:{n:"Indiana",t:"flat",b:{s:[[0,.0295]]},std:[0,0],ex:[1000,2000,1000],local:.0150,
  mil:{k:"full"},ss:"exempt",p529:{s:7500,m:7500,per:"ret",cr:true,rate:.20},
  note:"Every county adds a local income tax (about 1.5% average, modeled). 529 is a 20% credit on up to $7,500 (max $1,500). State rate 2.9% from 2027 (HB 1001).",v:["county rate — set yours"],
  sched:{2027:{b:{s:[[0,.029]]}}}},
IA:{muni:"all",n:"Iowa",t:"flat",b:{s:[[0,.038]]},std:"fed",ex:[40,80,40],exCr:true,
  mil:{k:"full"},ss:"exempt",p529:{s:6100,m:12200,per:"ben"},note:"Retirement income is exempt for 55+.",v:["529 cap indexes yearly"]},
KS:{n:"Kansas",t:"grad",b:{s:[[0,.052],[23000,.0558]],m:[[0,.052],[46000,.0558]]},std:[3605,8240],ex:[9160,18320,2320],
  mil:{k:"full"},ss:"exempt",p529:{s:3000,m:6000,per:"ben"},note:"Social Security exempt from 2024."},
KY:{n:"Kentucky",t:"flat",b:{s:[[0,.035]]},std:[3360,6720],local:.0200,
  mil:{k:"cap",cap:31110,note:"Fully exempt if all service was before 1998; otherwise up to $31,110 under the pension exclusion."},ss:"exempt",p529:null,
  note:"Most cities and counties levy occupational taxes (about 2% modeled).",v:["military exemption (pending legislation)","local rate — set yours"]},
LA:{n:"Louisiana",t:"flat",b:{s:[[0,.03]]},std:[12875,25750],
  mil:{k:"full"},ss:"exempt",p529:{s:2400,m:4800,per:"ben"},note:"Flat 3% from 2025 (Act 11)."},
ME:{n:"Maine",t:"grad",b:{s:[[0,.058],[27399,.0675],[64849,.0715]],m:[[0,.058],[54849,.0675],[129749,.0715]]},std:[8350,16700],ex:[5300,10600,305],exCr:"dep",
  mil:{k:"full"},ss:"exempt",p529:{s:1000,m:1000,per:"ben",agi:{s:100000,m:200000}},note:"$305 refundable credit per dependent.",v:["standard deduction conformity"]},
MD:{n:"Maryland",t:"grad",b:{s:[[0,.02],[1000,.03],[2000,.04],[3000,.0475],[100000,.05],[125000,.0525],[150000,.055],[250000,.0575],[500000,.0625],[1000000,.065]],
  m:[[0,.02],[1000,.03],[2000,.04],[3000,.0475],[150000,.05],[175000,.0525],[225000,.055],[300000,.0575],[600000,.0625],[1200000,.065]]},std:[3350,6700],ex:[3200,6400,3200],local:.0300,
  mil:{k:"cap",cap:12500,cap55:20000,note:"$12,500 under 55; $20,000 from 55."},ss:"exempt",p529:{s:2500,m:5000,per:"ben"},
  note:"County tax of 2.25%-3.3% (3.0% modeled). 2% surtax on capital gains for AGI over $350k (not modeled).",v:["county rate — set yours"]},
MA:{n:"Massachusetts",t:"grad",b:{s:[[0,.05],[1083150,.09]]},std:[0,0],ex:[4400,8800,1000],
  mil:{k:"full"},ss:"exempt",p529:{s:1000,m:2000,per:"tp"},cc:{amt:440,age:13,note:"$440 per child under 13 (or dependent 65+ / disabled)."},
  note:"4% surtax on income over $1,083,150. Short-term gains taxed at 8.5%."},
MI:{n:"Michigan",t:"flat",b:{s:[[0,.0425]]},std:[0,0],ex:[5900,11800,5900],local:0,
  mil:{k:"full"},ss:"exempt",p529:{s:5000,m:10000,per:"tp"},note:"24 cities levy a local income tax (Detroit 2.4%) — not modeled."},
MN:{n:"Minnesota",t:"grad",b:{s:[[0,.0535],[33310,.068],[109430,.0785],[203150,.0985]],m:[[0,.0535],[48700,.068],[193480,.0785],[337930,.0985]]},std:[15300,30600],ex:[0,0,5300],
  mil:{k:"full"},ss:"fed",ssExempt:{s:84490,m:108320},ssNote:"Exempt below about $84k single / $108k joint AGI; phased in above.",
  p529:{s:1500,m:3000,per:"tp"},note:"Child credit ($1,750) phases out at incomes far below a pilot's. 1% surtax on investment income over $1M.",v:["Social Security threshold"]},
MS:{n:"Mississippi",t:"flat",b:{s:[[0,0],[10000,.04]]},std:[2300,4600],ex:[6000,12000,1500],
  mil:{k:"full"},ss:"exempt",p529:{s:10000,m:20000,per:"tp"},note:"Rate falls toward 3% by 2030: 3.75% in 2027 (HB 1, 2025).",
  sched:{2027:{b:{s:[[0,0],[10000,.0375]]}}}},
MO:{n:"Missouri",t:"grad",b:{s:[[0,0],[1348,.02],[2696,.025],[4044,.03],[5392,.035],[6740,.04],[8088,.045],[9436,.047]]},std:"fed",
  mil:{k:"full"},ss:"exempt",p529:{s:8000,m:16000,per:"tp"},capGainsExempt:true,
  note:"Capital gains exempt from 2025. Federal tax deduction phases out with income (not modeled). Kansas City and St. Louis levy 1% earnings taxes."},
MT:{n:"Montana",t:"grad",b:{s:[[0,.047],[47500,.0565]],m:[[0,.047],[95000,.0565]]},std:"fed0",
  mil:{k:"pct",pct:.5,note:"50% of military retired pay exempt (2024-2028)."},ss:"fed",ssNote:"Taxed as on the federal return; seniors get a $5,500 subtraction.",
  p529:{s:3000,m:6000,per:"tp"},note:"Starts from federal taxable income. Lower rate on long-term gains (not modeled). 2027 (HB 337): 4.7% to $65,000 single / $130,000 joint, 5.4% above.",v:["military exemption sunset"],
  sched:{2027:{b:{s:[[0,.047],[65000,.054]],m:[[0,.047],[130000,.054]]}}}},
NE:{n:"Nebraska",t:"grad",b:{s:[[0,.0246],[4130,.0351],[24760,.0455]],m:[[0,.0246],[8250,.0351],[49530,.0455]]},std:[8850,17700],ex:[176,352,176],exCr:true,
  mil:{k:"full"},ss:"exempt",p529:{s:10000,m:10000,per:"ret"},note:"Top rate 3.99% from 2027 (LB 754).",
  sched:{2027:{b:{s:[[0,.0246],[4130,.0351],[24760,.0399]],m:[[0,.0246],[8250,.0351],[49530,.0399]]}}},v:["2027 bracket thresholds (indexed; 2026 figures carried forward)"]},
NV:{n:"Nevada",t:"none",mil:{k:"na"},ss:"exempt",note:"No individual income tax."},
NH:{n:"New Hampshire",t:"none",mil:{k:"na"},ss:"exempt",note:"No tax on wages; the interest and dividends tax ended after 2024."},
NJ:{n:"New Jersey",t:"grad",b:{s:[[0,.014],[20000,.0175],[35000,.035],[40000,.0553],[75000,.0637],[500000,.0897],[1000000,.1075]],
  m:[[0,.014],[20000,.0175],[50000,.0245],[70000,.035],[80000,.0553],[150000,.0637],[500000,.0897],[1000000,.1075]]},std:[0,0],ex:[1000,2000,1500],
  mil:{k:"full"},ss:"exempt",p529:{s:10000,m:10000,per:"tp",agi:{s:200000,m:200000}},note:"NJ payroll lines on the W-2 of an EWR-based pilot are SDI/FLI/UI payroll taxes, not income tax."},
NM:{n:"New Mexico",t:"grad",b:{s:[[0,.015],[5500,.032],[16500,.043],[33500,.047],[66500,.049],[210000,.059]],m:[[0,.015],[8000,.032],[25000,.043],[50000,.047],[100000,.049],[315000,.059]]},std:"fed",ex:[0,0,4000],
  mil:{k:"cap",cap:30000,note:"Up to $30,000 excluded for 2024-2026."},ss:"fed",ssExempt:{s:100000,m:150000},ssNote:"Exempt below $100k single / $150k joint AGI.",
  p529:{all:true,per:"ben"},note:"Full 529 contribution deductible.",v:["military exclusion after 2026"]},
NY:{n:"New York",t:"grad",b:{s:[[0,.039],[8500,.044],[11700,.0515],[13900,.054],[80650,.059],[215400,.0685],[1077550,.0965],[5000000,.103],[25000000,.109]],
  m:[[0,.039],[17150,.044],[23600,.0515],[27900,.054],[161550,.059],[323200,.0685],[2155350,.0965],[5000000,.103],[25000000,.109]]},std:[8000,16050],ex:[0,0,1000],
  mil:{k:"full"},ss:"exempt",p529:{s:5000,m:10000,per:"tp"},cc:{amt:330,age:17,from:4,phase:{s:75000,m:110000},step:16.5,note:"Empire State Child Credit; phases out above $110k joint."},
  note:"NYC residents add 3.078%-3.876% (not modeled). Recapture of lower brackets at high incomes (not modeled). The five lowest rates drop 0.1 point from 2027.",v:["Empire credit amounts (2025 law raised them)"],
  sched:{2027:{b:{s:[[0,.038],[8500,.043],[11700,.0505],[13900,.053],[80650,.058],[215400,.0685],[1077550,.0965],[5000000,.103],[25000000,.109]],
    m:[[0,.038],[17150,.043],[23600,.0505],[27900,.053],[161550,.058],[323200,.0685],[2155350,.0965],[5000000,.103],[25000000,.109]]}}}},
NC:{n:"North Carolina",t:"flat",b:{s:[[0,.0399]]},std:[12750,25500],
  mil:{k:"full",note:"Exempt with 20+ years of service or a medical retirement (Bailey Act)."},ss:"exempt",p529:null,
  note:"3.49% for 2027-2029, 3.24% for 2030-2032, 2.99% after (S.L. 2026-41).",
  sched:{2027:{b:{s:[[0,.0349]]}},2030:{b:{s:[[0,.0324]]}},2033:{b:{s:[[0,.0299]]}}}},
ND:{n:"North Dakota",t:"grad",b:{s:[[0,0],[48475,.0195],[244825,.025]],m:[[0,0],[80975,.0195],[298075,.025]]},std:"fed0",
  mil:{k:"full"},ss:"exempt",p529:{s:5000,m:10000,per:"tp"},note:"Starts from federal taxable income."},
OH:{n:"Ohio",t:"flat",b:{s:[[0,0],[26050,.0275]]},std:[0,0],ex:[2400,4800,2400],local:.0200,
  mil:{k:"full"},ss:"exempt",p529:{s:4000,m:4000,per:"ben"},note:"Most cities and many school districts levy income tax (about 2% modeled).",v:["local rate — set yours"]},
OK:{muni:"all",n:"Oklahoma",t:"grad",b:{s:[[0,0],[3750,.025],[4900,.035],[7200,.045]],m:[[0,0],[7500,.025],[9800,.035],[14400,.045]]},std:[6350,12700],ex:[1000,2000,1000],
  mil:{k:"full"},ss:"exempt",p529:{s:10000,m:20000,per:"tp"}},
OR:{n:"Oregon",t:"grad",b:{s:[[0,.0475],[4550,.0675],[11400,.0875],[125000,.099]],m:[[0,.0475],[9100,.0675],[22800,.0875],[250000,.099]]},std:[2910,5820],ex:[256,512,256],exCr:true,
  mil:{k:"tax",note:"Taxed, except a partial subtraction for service before Oct 1, 1991, and a federal pension credit for lower incomes."},ss:"exempt",
  p529:{s:3600,m:7200,per:"ret",cr:true,rate:.05},note:"Exemption credit phases out above $100k/$200k AGI (not modeled). Portland-area Metro and county taxes not modeled."},
PA:{n:"Pennsylvania",t:"flat",b:{s:[[0,.0307]]},std:[0,0],local:.0150,
  mil:{k:"full"},ss:"exempt",p529:{s:19000,m:38000,per:"ben"},retireExempt:true,
  note:"Retirement income, including IRA/401(k) distributions after retirement age, is not taxed. Local earned-income taxes about 1.5% (modeled; Philadelphia 3.74%)."},
RI:{n:"Rhode Island",t:"grad",b:{s:[[0,.0375],[82050,.0475],[186450,.0599]]},std:[11200,22400],ex:[5250,10500,5250],
  mil:{k:"full"},ss:"fed",ssExempt:{s:104200,m:130250},ssNote:"Exempt at full retirement age below about $104k/$130k AGI.",p529:{s:500,m:1000,per:"tp"},
  note:"Surtax on taxable income over $1M (indexed): 1% in 2027, 2% in 2028, 3% from 2029 (FY2027 budget).",
  sched:{2027:{b:{s:[[0,.0375],[82050,.0475],[186450,.0599],[1000000,.0699]]}},2028:{b:{s:[[0,.0375],[82050,.0475],[186450,.0599],[1000000,.0799]]}},2029:{b:{s:[[0,.0375],[82050,.0475],[186450,.0599],[1000000,.0899]]}}}},
SC:{n:"South Carolina",t:"grad",b:{s:[[0,0],[3640,.03],[18230,.06]]},std:[8350,16700],ex:[0,0,4930],
  mil:{k:"full"},ss:"exempt",p529:{all:true,per:"ben"},note:"Full 529 contribution deductible.",v:["2026 top rate (cut scheduled)"]},
SD:{n:"South Dakota",t:"none",mil:{k:"na"},ss:"exempt",note:"No individual income tax."},
TN:{n:"Tennessee",t:"none",mil:{k:"na"},ss:"exempt",note:"No individual income tax."},
TX:{n:"Texas",t:"none",mil:{k:"na"},ss:"exempt",note:"No individual income tax."},
UT:{n:"Utah",t:"flat",b:{s:[[0,.045]]},std:[966,1932],stdCr:true,ex:[0,0,2111],
  mil:{k:"full",note:"Military retirement credit equal to the tax on it."},ss:"fed",ssNote:"Taxed, with a credit that phases out above $54k/$90k AGI.",
  p529:{s:2560,m:5120,per:"ben",cr:true,rate:.045},note:"Taxpayer credit (shown as the standard deduction credit) phases out with income (not modeled).",v:["2026 rate (4.45% proposed)"]},
VT:{n:"Vermont",t:"grad",b:{s:[[0,.0335],[49400,.066],[119700,.076],[249700,.0875]],m:[[0,.0335],[82500,.066],[199450,.076],[304000,.0875]]},std:[7650,15300],ex:[5300,10600,5300],
  mil:{k:"cap",cap:Infinity,agi:{s:125000,m:125000},agiTop:175000,note:"Fully exempt under $125k AGI, phased out to $175k."},ss:"fed",ssExempt:{s:50000,m:65000},ssNote:"Exempt below $50k/$65k AGI.",
  p529:{s:2500,m:5000,per:"ben",cr:true,rate:.10}},
VA:{n:"Virginia",t:"grad",b:{s:[[0,.02],[3000,.03],[5000,.05],[17000,.0575]]},std:"va",ex:[930,1860,930],
  mil:{k:"cap",cap:40000,note:"Up to $40,000 subtracted from 2025 (fully phased in)."},ss:"exempt",
  p529:{s:4000,m:4000,per:"acct"},
  /* Itemized: required when the federal return itemizes (Va. Code § 58.1-322.03). Overall limitation (pre-1990 IRC § 68,
     "Pease") above these 2025 AGI thresholds, indexed with the inflation lever after 2025 (Virginia Schedule A instructions). */
  item:{pease:{y:2025, mfj:399200, hoh:365950, single:332700, mfs:199600}},
  note:"Standard deduction $8,750/$17,500 for 2025-26, $18,400 joint in 2027, $18,600 in 2028-29, then back to $3,000/$6,000 unless extended (HB30). If you itemize federally you must itemize in Virginia: mortgage interest, real estate tax and charity, with state income tax taken back out; above $399,200 AGI (joint, 2025) the old Pease limitation trims them. 529 deduction is $4,000 per account with unlimited carryforward; 70+ may deduct all.",
  v:["Pease thresholds after 2025 are indexed estimates"]},
WA:{n:"Washington",t:"none",mil:{k:"na"},ss:"exempt",capGains:{rate:.07,thr:278000,top:.09,topThr:1000000},note:"No tax on wages. 7% tax on long-term capital gains above $278,000 (9% above $1M)."},
WV:{n:"West Virginia",t:"grad",b:{s:[[0,.0222],[10000,.0296],[25000,.0333],[40000,.0444],[60000,.0482]]},std:[0,0],ex:[2000,4000,2000],
  mil:{k:"full"},ss:"exempt",p529:{all:true,per:"tp"},note:"Social Security fully exempt from 2026."},
WI:{muni:"all",n:"Wisconsin",t:"grad",b:{s:[[0,.035],[15110,.044],[51950,.053],[332720,.0765]],m:[[0,.035],[20150,.044],[69260,.053],[443630,.0765]]},std:[13960,25840],ex:[700,1400,700],
  mil:{k:"full"},ss:"exempt",p529:{s:5280,m:5280,per:"ben"},note:"Standard deduction phases out with income (not modeled at the full amount shown).",v:["standard deduction phase-out"]},
WY:{n:"Wyoming",t:"none",mil:{k:"na"},ss:"exempt",note:"No individual income tax."}
};
var STATE_SOURCES = [
  ["Colorado 2026 Blue Book — Amendment 87", "https://content.leg.colorado.gov/sites/default/files/2026-blue-book-en-accessible.pdf"],
  ["Hawaii Announcement 2024-03 (Act 46 brackets) and Act 24 (2026)", "https://files.hawaii.gov/tax/news/announce/ann24-03.pdf"],
  ["Montana DOR — HB 337 2026-2027 rates", "https://revenue.mt.gov/news/recent-news/HB-337"],
  ["Georgia HB 463 (2026) — 4.99% rate", "https://www.legis.ga.gov/legislation/70350"],
  ["Tax Foundation — State Individual Income Tax Rates and Brackets, 2026", "https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/"],
  ["MOAA — Military State Report Card and Tax Guide", "https://www.moaa.org/content/state-report-card/statereportcard/"],
  ["Saving for College — 529 state tax deductions", "https://www.savingforcollege.com/compare-529-plans/state-tax-deductions"],
  ["Virginia HB30 (2024 Special Session I) — standard deduction schedule", "https://lis.virginia.gov/"]
];
/* Virginia's standard deduction by year (single; joint is double). Reverts after 2029 unless extended. */
function vaStdFor(y, extend){
  const j = y<=2026 ? 17500 : y===2027 ? 18400 : y<=2029 ? 18600 : (extend ? 18600 : 6000);
  return {s:j/2, m:j};
}
/* A state's rules for a tax year: the 2026 entry with each scheduled change up to that year laid over it.
   yr is the year the latest change took effect; indexing with the inflation lever starts from it. */
function stateRules(code, y){
  const S = STATES[code];
  if(!S || !S.sched) return S;
  let out = S;
  Object.keys(S.sched).map(Number).sort((a,b)=>a-b).forEach(yr => { if(y>=yr) out = Object.assign({}, out, S.sched[yr], {yr}); });
  return out;
}
var STATE_CODES = Object.keys(STATES).sort((a,b)=>STATES[a].n.localeCompare(STATES[b].n));
