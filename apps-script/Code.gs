/**
 * CIO Sheet — phone link for the CIO app for United pilots.
 *
 * Paste this whole file into the sheet's Extensions → Apps Script editor (replacing what's there),
 * save, then Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone → Deploy.
 * Back in the sheet choose CIO → Set up phone link and copy the URL and token into the app.
 *
 * The web app answers GET ?token=… with one JSON document built from the sheet's tabs:
 *   profile, accounts, portfolio, income, dependents, goals, realEstate, unitedPay, divCalendar
 * Without the right token it returns nothing but an error. The token lives in this script's
 * properties, never in the sheet. Replaces the Report.json script of the original CIO Workstation.
 */
var CIO_VERSION = 1;
var TABS = {profile:'Profile', accounts:'Accounts', portfolio:'Portfolio', income:'Income', dependents:'Dependents',
            goals:'Goals', realEstate:'Real Estate', pay:'United Pay', rates:'Div Rates', received:'Div Received'};
var HEADER_ROW = 3;   /* every table tab: title in row 1, help in row 2, headers in row 3, data from row 4 */

/* Header text (lower-cased, letters and digits only) → JSON key */
var MAP = {
  accounts:   {code:'code', accountname:'name', owner:'owner', accounttype:'type', institution:'institution', includeinplan:'include'},
  portfolio:  {account:'account', ticker:'ticker', shares:'shares', totalcost:'cost', price:'price', balance:'mv', annualdividends:'div',
               assetclassoptional:'assetClass', assetclass:'assetClass'},
  income:     {source:'name', owner:'owner', type:'type', annualamounttodays:'amount', annualamount:'amount', startyear:'start', endyear:'end', annualgrowth:'growth'},
  dependents: {name:'name', birthyear:'birthYear', '529balance':'bal529', custodialutmabalance:'balUtma', '529contributionyr':'c529',
               k12tuitionyr:'k12Tuition', k12startyear:'k12Start', k12endyear:'k12End', collegecostyrtodays:'collegeCost',
               collegestartyear:'collegeStart', collegeyears:'collegeYears'},
  goals:      {goal:'name', year:'year', amounttodays:'amount', paidfrom:'source', child:'kid', repeatyears:'years', growwithinflation:'inflate'},
  realEstate: {property:'name', owner:'owner', use:'use', marketvalue:'value', mortgagebalance:'mortgage', interestrate:'rate',
               monthlypaymentpi:'payment', monthlypayment:'payment', payoffyear:'payoff'},
  rates:      {ticker:'t', name:'name', type:'type', annualshare:'rate', paymonths:'months', taxcharacter:'tax'},
  received:   {date:'date', account:'acct', ticker:'t', amount:'amt', reinvested:'reinv'}
};

function onOpen(){
  SpreadsheetApp.getUi().createMenu('CIO')
    .addItem('Set up phone link', 'setupPhoneLink')
    .addItem('Change web app URL', 'changeWebAppUrl')
    .addItem('New token (unlinks old phones)', 'newToken')
    .addItem('Preview what the app receives', 'previewJson')
    .addToUi();
}
function token_(){
  var p = PropertiesService.getScriptProperties(), t = p.getProperty('CIO_TOKEN');
  if(!t){ t = Utilities.getUuid().replace(/-/g,''); p.setProperty('CIO_TOKEN', t); }
  return t;
}
function newToken(){
  PropertiesService.getScriptProperties().deleteProperty('CIO_TOKEN');
  setupPhoneLink();
}
/* The web app's /exec URL, pasted once by the pilot and kept here. ScriptApp.getService().getUrl() is not
   used: it can return the editor's /dev test URL or another deployment's URL, not the one in Manage deployments. */
var EXEC_URL = /^https:\/\/script\.google\.com\/(a\/macros\/[^\/]+|macros)\/s\/[\w-]+\/exec$/;
function webAppUrl_(){
  var url = PropertiesService.getScriptProperties().getProperty('CIO_URL') || '';
  return EXEC_URL.test(url) ? url : '';
}
function askWebAppUrl_(){
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Web app URL',
    'In Extensions → Apps Script choose Deploy → Manage deployments and copy the Web app URL. ' +
    'It ends in /exec (not /dev). If there is no deployment yet, first choose Deploy → New deployment → Web app, ' +
    'Execute as Me, Who has access Anyone. Paste the URL here:', ui.ButtonSet.OK_CANCEL);
  if(r.getSelectedButton() !== ui.Button.OK) return null;
  var url = r.getResponseText().trim();
  if(!EXEC_URL.test(url)){
    ui.alert('That is not a web app URL. It should start with https://script.google.com/ and end with /exec.');
    return null;
  }
  PropertiesService.getScriptProperties().setProperty('CIO_URL', url);
  return url;
}
function changeWebAppUrl(){
  if(askWebAppUrl_() !== null) setupPhoneLink();
}
function setupPhoneLink(){
  var url = webAppUrl_();
  if(!url){ url = askWebAppUrl_(); if(url === null) return; }
  var html = '<div style="font:14px/1.5 Arial,sans-serif">' +
    '<p><b>Web app URL</b><br><textarea rows="3" style="width:100%">' + url + '</textarea></p>' +
    '<p><b>Token</b><br><input style="width:100%;font-size:14px" value="' + token_() + '" readonly></p>' +
    '<p>Open the CIO app → More → Link my sheet, paste both, tap <b>Save and pull</b>.</p>' +
    '<p style="color:#5b6560;font-size:12px">The URL alone shows nothing; the app must send the token. Keep both private. ' +
    'CIO → New token makes every linked phone ask again. If you make a new deployment, use CIO → Change web app URL.</p></div>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(460).setHeight(340), 'CIO phone link');
}
function previewJson(){
  var json = JSON.stringify(buildPayload_(), null, 1);
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput('<pre style="font-size:11px;white-space:pre-wrap">' +
    json.replace(/&/g,'&amp;').replace(/</g,'&lt;').slice(0, 60000) + '</pre>').setWidth(640).setHeight(520), 'What the app receives');
}

function doGet(e){
  var given = (e && e.parameter && e.parameter.token) || '';
  var out;
  if(!given || given !== token_()) out = {error:'Token missing or wrong. In the sheet choose CIO → Set up phone link and copy the token again.'};
  else { try{ out = buildPayload_(); }catch(err){ out = {error:'Sheet error: ' + err.message}; } }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function buildPayload_(){
  var ss = SpreadsheetApp.getActiveSpreadsheet(), tz = ss.getSpreadsheetTimeZone();
  SpreadsheetApp.flush();
  var accounts = table_(ss, TABS.accounts, MAP.accounts, tz).filter(function(r){ return r.code; });
  var portfolio = table_(ss, TABS.portfolio, MAP.portfolio, tz).filter(function(r){ return r.ticker && r.account; });
  return {
    version: CIO_VERSION,
    asOf: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'),
    sheet: ss.getName(),
    profile: profile_(ss, tz),
    accounts: accounts,
    portfolio: portfolio,
    income: table_(ss, TABS.income, MAP.income, tz).filter(function(r){ return r.type && r.amount; }),
    dependents: table_(ss, TABS.dependents, MAP.dependents, tz).filter(function(r){ return r.name; }),
    goals: table_(ss, TABS.goals, MAP.goals, tz).filter(function(r){ return r.name && r.amount; }),
    realEstate: table_(ss, TABS.realEstate, MAP.realEstate, tz).filter(function(r){ return r.value || r.mortgage; }),
    unitedPay: unitedPay_(ss, tz),
    divCalendar: divCalendar_(ss, tz, accounts, portfolio)
  };
}
function norm_(h){ return String(h||'').toLowerCase().replace(/[^a-z0-9]/g,''); }
function cell_(v, tz){
  if(v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  return v;
}
/* Reads a tab by its header names, so columns can be moved or added without breaking the app. */
function table_(ss, name, map, tz){
  var sh = ss.getSheetByName(name);
  if(!sh || sh.getLastRow() <= HEADER_ROW) return [];
  var vals = sh.getRange(HEADER_ROW, 1, sh.getLastRow()-HEADER_ROW+1, sh.getLastColumn()).getValues();
  var keys = vals[0].map(function(h){ var n = norm_(h); return map[n] || null; });
  var out = [];
  for(var i=1;i<vals.length;i++){
    var o = {}, any = false;
    for(var j=0;j<keys.length;j++){
      if(!keys[j]) continue;
      var v = cell_(vals[i][j], tz);
      if(v !== '' && v !== null){ o[keys[j]] = v; any = true; }
    }
    if(any) out.push(o);
  }
  return out;
}
/* Profile: column E holds the key for each answer in column C. */
function profile_(ss, tz){
  var sh = ss.getSheetByName(TABS.profile), o = {};
  if(!sh) return o;
  var vals = sh.getRange(1, 1, sh.getLastRow(), 5).getValues();
  vals.forEach(function(r){
    var k = String(r[4]||'').trim();
    if(k && /^[a-zA-Z0-9]+$/.test(k) && r[2] !== '' && r[2] !== null) o[k] = cell_(r[2], tz);
  });
  return o;
}
/* United Pay: row 4 holds keys like "WB CA", rows 6-17 the twelve longevity years. */
function unitedPay_(ss, tz){
  var sh = ss.getSheetByName(TABS.pay);
  if(!sh) return null;
  var eff = cell_(sh.getRange('B3').getValue(), tz);
  var keys = sh.getRange('B4:K4').getValues()[0];
  var labels = sh.getRange('B5:K5').getValues()[0];
  var grid = sh.getRange('B6:K17').getValues();
  var cats = {};
  keys.forEach(function(k, j){
    var m = String(k||'').trim().match(/^(\w+)\s+(CA|FO)$/); if(!m) return;
    var col = grid.map(function(r){ return +r[j]; });
    if(!col.every(function(x){ return x > 0; })) return;
    cats[m[1]] = cats[m[1]] || {label: String(labels[j]||'').replace(/\s+(Captain|FO|First Officer)$/i,'')};
    cats[m[1]][m[2]] = col;
  });
  return {effective: eff, source: String(sh.getRange('A2').getValue()||''), categories: cats};
}
/* Dividend calendar in the shape the app's Dividends tab expects. */
function divCalendar_(ss, tz, accounts, portfolio){
  var rates = table_(ss, TABS.rates, MAP.rates, tz), byT = {};
  rates.forEach(function(r){ if(r.t) byT[String(r.t).toUpperCase()] = r; });
  var bucket = {};
  accounts.forEach(function(a){
    var t = String(a.type||'');
    bucket[String(a.code).toUpperCase()] = /UTMA|UGMA/i.test(t) ? 'utma' :
      /IRA|401|403|457|TSP|SEP|SIMPLE|HSA|529|Roth/i.test(t) ? 'sheltered' : 'taxable';
  });
  var payers = {}, portDiv = 0;
  portfolio.forEach(function(p){
    var t = String(p.ticker).toUpperCase(), r = byT[t] || {}, sh = +p.shares || 0;
    var b = bucket[String(p.account).toUpperCase()] || 'taxable';
    var rate = +r.rate || 0, annual = sh * rate;
    portDiv += +p.div || 0;
    var o = payers[t] = payers[t] || {t:t, name:r.name||'', type:r.type||'', tax:r.tax||'Qualified', months:r.months||'', sh:0, rate:rate, annual:0, taxable:0, utma:0, sheltered:0};
    o.sh += sh; o.annual += annual; o[b] += annual;
  });
  var list = Object.keys(payers).map(function(k){ return payers[k]; }).filter(function(p){ return p.sh > 0; });
  var total = list.reduce(function(a,p){ return a + p.annual; }, 0);
  return {version:1, asOf: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), check: Math.round(total - portDiv),
          payers: list, receipts: table_(ss, TABS.received, MAP.received, tz)};
}
