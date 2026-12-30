'use strict';
const CFG='myFinanceCfg',TOK='myFinanceTok',SCOPE='https://www.googleapis.com/auth/spreadsheets',API='https://sheets.googleapis.com/v4/spreadsheets/';
const tabs={income:'Income',expense:'Expenses',savings:'Savings'};
const data={income:[],expense:[],savings:[],creditCards:[],cardBills:[],presets:[],reportDate:'',editing:{}};
let cfg=readCfg(),token='',expires=0,busy=false,poll=0;
const $=id=>document.getElementById(id),today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')},money=n=>'₹'+(Number(n)||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function readCfg(){try{return JSON.parse(localStorage.getItem(CFG)||'{}')}catch(e){return {}}}
function toast(s){const x=$('toast');x.textContent=s;x.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>x.classList.remove('show'),3500)}
function status(s,ok=true){const x=$('syncStatus');x.textContent=s;x.style.color=ok?'#166534':'#991b1b';x.style.background=ok?'#dcfce7':'#fee2e2';x.style.borderColor=ok?'#bbf7d0':'#fecaca'}
function idFrom(s){s=String(s||'').trim();const m=s.match(/\/spreadsheets\/d\/([\w-]+)/);return m?m[1]:s}
function saveSettings(){const clientId=$('clientIdInput').value.trim(),spreadsheetId=idFrom($('spreadsheetInput').value);if(!clientId.endsWith('.apps.googleusercontent.com')){toast('Enter a valid OAuth Client ID.');return false}if(!/^[\w-]{20,}$/.test(spreadsheetId)){toast('Paste your Google Spreadsheet URL or ID.');return false}cfg={clientId,spreadsheetId};localStorage.setItem(CFG,JSON.stringify(cfg));$('sheetLink').href='https://docs.google.com/spreadsheets/d/'+spreadsheetId+'/edit';$('sheetLink').hidden=false;return true}
function restoreToken(){try{const t=JSON.parse(sessionStorage.getItem(TOK)||'null');if(t&&t.token&&t.exp>Date.now()+60000){token=t.token;expires=t.exp;return true}}catch(e){}return false}
function connectGoogle(){if(!saveSettings())return;if(!window.google?.accounts?.oauth2){toast('Google sign-in is loading. Refresh and retry.');return}status('Opening Google sign-in…',false);let completed=false;const client=google.accounts.oauth2.initTokenClient({client_id:cfg.clientId,scope:SCOPE,callback:async r=>{completed=true;status('Google response received; loading spreadsheet…',false);try{if(r.error||!r.access_token)throw Error(r.error_description||r.error||'Google did not return an access token.');token=r.access_token;expires=Date.now()+Number(r.expires_in||3600)*1000;try{sessionStorage.setItem(TOK,JSON.stringify({token,exp:expires}))}catch(storageError){console.warn('Session storage unavailable; token remains active for this page.',storageError)}$('setupPanel').hidden=true;await loadData(false);clearInterval(poll);poll=setInterval(()=>{if(document.visibilityState==='visible')loadData(true)},30000)}catch(err){status('Google authorization response failed',false);toast(err.message||'Could not finish Google authorization.');console.error(err)}},error_callback:e=>{completed=true;status('Google sign-in did not complete',false);toast((e.type||'popup_error')+': '+(e.message||'Google sign-in window did not return a response.'));console.error('Google sign-in error:',e)}});try{client.requestAccessToken({prompt:''})}catch(err){completed=true;status('Could not open Google sign-in',false);toast(err.message||'Chrome could not open Google sign-in.');console.error(err)}setTimeout(()=>{if(!completed&&document.visibilityState==='visible'){status('Waiting for Google response',false);toast('Google has not returned a response yet. Keep this page open and check whether Chrome opened another tab.')}},45000)}
async function api(path,method='GET',body){if(!token&&!restoreToken())throw Error('Tap Connect Google to authorize access.');if(expires<Date.now()+60000)throw Error('Google session expired. Tap Connect Google again.');const r=await fetch(API+cfg.spreadsheetId+path,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const text=await r.text();let j={};try{j=text?JSON.parse(text):{}}catch(e){}if(!r.ok){if(r.status===401||r.status===403){token='';sessionStorage.removeItem(TOK);status('Google authorization needed',false)}throw Error(j.error?.message||'Google Sheets request failed ('+r.status+').')}return j}
const rangePath=(tab,range)=>'/values/'+encodeURIComponent(tab+'!'+range)+'?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER';
async function readSheet(tab,range='A1:L'){return (await api(rangePath(tab,range))).values||[]}
const creditCardHeaders=['ID','Card','Payment Type','Description','Category','Purchase Date','Purchase Amount','EMI Tenure Months','Monthly EMI','First EMI Date','Installments Posted','Notes','Updated At','Deleted','Origin'];
const cardBillHeaders=['Bill ID','Card','Statement Date','Cycle Start','Cycle End','Payment Window Start','Payment Window End','Tracked Expenses','Statement Amount','Amount Paid','Payment Date','Status','Notes','Updated At'];
const expenseLinkHeaders=['Payment Method','Credit Card ID','Installment No.'];
async function writeSheetRange(tab,range,values){return api('/values/'+encodeURIComponent(tab+'!'+range)+'?valueInputOption=RAW','PUT',{values})}
async function ensureCreditCardSheets(){
  const meta=await api('?fields=sheets.properties');
  const titles=(meta.sheets||[]).map(s=>s.properties?.title);
  const requests=[];
  if(!titles.includes('Credit Cards'))requests.push({addSheet:{properties:{title:'Credit Cards'}}});
  if(!titles.includes('Card Bills'))requests.push({addSheet:{properties:{title:'Card Bills'}}});
  if(requests.length)await api(':batchUpdate','POST',{requests});

  const cardHeaderRows=await readSheet("'Credit Cards'",'A1:O1');
  let cardHeader=cardHeaderRows[0]||[];
  if(!cardHeader[0])await writeSheetRange("'Credit Cards'",'A1:O1',[creditCardHeaders]);
  else{
    if(String(cardHeader[10]||'')==='Installments Paid'){
      await writeSheetRange("'Credit Cards'",'K1:K1',[['Installments Posted']]);
      cardHeader[10]='Installments Posted';
    }
    if(creditCardHeaders.some((name,i)=>String(cardHeader[i]||'')!==name))throw Error('The Credit Cards sheet headings do not match the app template. I stopped to protect your existing data.');
  }

  const billHeaderRows=await readSheet("'Card Bills'",'A1:N1');
  const billHeader=billHeaderRows[0]||[];
  if(!billHeader[0])await writeSheetRange("'Card Bills'",'A1:N1',[cardBillHeaders]);
  else if(cardBillHeaders.some((name,i)=>String(billHeader[i]||'')!==name))throw Error('The Card Bills sheet already has different headings. I stopped to protect your existing data.');

  const expHeaderRows=await readSheet('Expenses','A1:O1');
  const expHeader=expHeaderRows[0]||[];
  const existing=expHeader.slice(12,15);
  if(existing.some((v,i)=>v&&String(v)!==expenseLinkHeaders[i]))throw Error('Expenses columns M to O already contain other headings. I stopped to protect your existing data.');
  if(expenseLinkHeaders.some((name,i)=>String(existing[i]||'')!==name))await writeSheetRange('Expenses','M1:O1',[expenseLinkHeaders]);
}
function dateCell(v,time=false){if(v===''||v==null)return '';const d=typeof v==='number'?new Date(Date.UTC(1899,11,30)+v*86400000):new Date(v);if(isNaN(d))return String(v);return time?d.toISOString():d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0')}
function parseLedger(rows){return rows.slice(1).map(r=>({id:String(r[0]||''),source:String(r[1]||''),category:String(r[2]||'Other'),date:dateCell(r[3]),day:String(r[4]||''),month:String(r[5]||''),amount:Number(r[6])||0,currentValue:r[7]===''||r[7]==null?'':Number(r[7])||0,notes:String(r[8]||''),updatedAt:dateCell(r[9],true),deleted:r[10]===true||String(r[10]).toUpperCase()==='TRUE',origin:String(r[11]||''),paymentMethod:String(r[12]||''),creditCardId:String(r[13]||''),installmentNo:String(r[14]||'')})).filter(x=>x.id&&!x.deleted)}
function parseCreditCards(rows){return rows.slice(1).map(r=>({id:String(r[0]||''),card:String(r[1]||''),paymentType:String(r[2]||''),source:String(r[3]||''),category:String(r[4]||'Other expenses'),purchaseDate:dateCell(r[5]),purchaseAmount:Number(r[6])||0,emiTenure:Number(r[7])||0,monthlyEmi:Number(r[8])||0,emiStartDate:dateCell(r[9]),installmentsPosted:Number(r[10])||0,notes:String(r[11]||''),updatedAt:dateCell(r[12],true),deleted:r[13]===true||String(r[13]).toUpperCase()==='TRUE',origin:String(r[14]||'')})).filter(x=>x.id&&!x.deleted)}
function parseCardBills(rows){return rows.slice(1).map(r=>({id:String(r[0]||''),card:String(r[1]||''),statementDate:dateCell(r[2]),cycleStart:dateCell(r[3]),cycleEnd:dateCell(r[4]),paymentStart:dateCell(r[5]),paymentEnd:dateCell(r[6]),trackedExpenses:Number(r[7])||0,statementAmount:Number(r[8])||0,amountPaid:Number(r[9])||0,paymentDate:dateCell(r[10]),status:String(r[11]||''),notes:String(r[12]||''),updatedAt:dateCell(r[13],true)})).filter(x=>x.id)}
function shiftMonthText(year,month,delta){const d=new Date(year,month-1+delta,1);return {year:d.getFullYear(),month:d.getMonth()+1,text:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}}
function statementCycleFor(dateText,card){
  const m=String(dateText||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return null;
  const y=Number(m[1]),mo=Number(m[2]),day=Number(m[3]),statementMonth=shiftMonthText(y,mo,day>=17?1:0),previous=shiftMonthText(statementMonth.year,statementMonth.month,-1),next=shiftMonthText(statementMonth.year,statementMonth.month,1);
  const statementDate=statementMonth.text+'-16',cycleStart=previous.text+'-17',cycleEnd=statementDate,paymentStart=next.text+'-01',paymentEnd=next.text+'-04';
  return {id:'bill-'+card+'-'+statementMonth.text,card,statementDate,cycleStart,cycleEnd,paymentStart,paymentEnd};
}
function cardBillStatus(bill){
  const paid=Number(bill.amountPaid)||0,amount=Number(bill.statementAmount)||0;
  if(amount>0&&paid>=amount-.005&&paid>0)return bill.paymentDate&&bill.paymentDate<=bill.paymentEnd?'Paid':'Paid late';
  if(paid>0)return 'Partially paid';
  const now=today();if(now>bill.paymentEnd)return 'Overdue';if(now>=bill.paymentStart&&now<=bill.paymentEnd)return 'Due 1–4';return 'Upcoming';
}
function formatShortDate(value){if(!value)return '—';const d=new Date(value+'T12:00:00');return isNaN(d)?value:d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})}
async function saveCardBill(bill){
  bill.status=cardBillStatus(bill);
  const row=[bill.id,bill.card,bill.statementDate,bill.cycleStart,bill.cycleEnd,bill.paymentStart,bill.paymentEnd,Number(bill.trackedExpenses)||0,Number(bill.statementAmount)||0,Number(bill.amountPaid)||0,bill.paymentDate||'',bill.status,bill.notes||'',new Date().toISOString()];
  const rows=await readSheet("'Card Bills'",'A1:N'),index=rows.findIndex((x,n)=>n>0&&String(x[0])===String(bill.id));
  if(index>0)await api('/values/'+encodeURIComponent("'Card Bills'!A"+(index+1)+":N"+(index+1))+'?valueInputOption=USER_ENTERED','PUT',{values:[row]});
  else await api('/values/'+encodeURIComponent("'Card Bills'!A:N")+':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS','POST',{values:[row]});
}
async function reconcileCardBills(){
  const groups=new Map();
  for(const expense of data.expense){
    const match=String(expense.paymentMethod||'').match(/^(AXIS|ICICI|HDFC) Credit Card$/);if(!match)continue;
    const cycle=statementCycleFor(expense.date,match[1]);if(!cycle||cycle.statementDate>today())continue;
    if(!groups.has(cycle.id))groups.set(cycle.id,{...cycle,trackedExpenses:0});
    groups.get(cycle.id).trackedExpenses+=Number(expense.amount)||0;
  }
  const byId=new Map(data.cardBills.map(b=>[b.id,b]));
  for(const group of groups.values()){
    let bill=byId.get(group.id);
    if(!bill){
      bill={...group,statementAmount:group.trackedExpenses,amountPaid:0,paymentDate:'',status:'Unpaid',notes:''};
      await saveCardBill(bill);data.cardBills.push(bill);byId.set(bill.id,bill);
    }else if(Math.abs((Number(bill.trackedExpenses)||0)-group.trackedExpenses)>.005){
      const amountWasAutoCalculated=Math.abs((Number(bill.statementAmount)||0)-(Number(bill.trackedExpenses)||0))<.005&&!(Number(bill.amountPaid)||0);
      bill.trackedExpenses=group.trackedExpenses;
      if(amountWasAutoCalculated)bill.statementAmount=group.trackedExpenses;
      await saveCardBill(bill);
    }
  }
  data.cardBills.sort((a,b)=>(b.statementDate||'').localeCompare(a.statementDate||''));
}

function parsePresets(rows){
  const header=(rows[0]||[]).map(normalizeHeader);
  const looksLikeHeader=header.some(x=>['name','preset','expense','title','item'].includes(x))&&header.some(x=>x.includes('amount'));
  const col=(aliases,fallback)=>{if(!looksLikeHeader)return fallback;for(const alias of aliases){const i=header.findIndex(h=>h===alias||h.includes(alias));if(i>=0)return i}return fallback};
  const idCol=col(['id','uid'],0),nameCol=col(['name','preset','expense','title','item','description'],1),categoryCol=col(['category'],2),amountCol=col(['amount','value'],3),enabledCol=col(['enabled','active','status'],4),start=1;
  return rows.slice(start).map((row,index)=>{
    const name=String(row[nameCol]??'').trim(),amount=Number(String(row[amountCol]??'').replace(/[₹,\\s]/g,''))||0;
    const enabledValue=row[enabledCol],enabled=enabledValue!==false&&!['FALSE','NO','0','INACTIVE','DISABLED'].includes(String(enabledValue??'TRUE').trim().toUpperCase());
    const id=String(row[idCol]??'').trim()||('legacy-fast-add-'+(index+1)+'-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-'));
    return {id,name,category:String(row[categoryCol]||'Other expenses'),amount,enabled};
  }).filter(x=>x.id&&x.enabled&&x.name&&x.amount>0);
}
async function loadData(silent=true){if(busy)return;if(!cfg.clientId||!cfg.spreadsheetId){status('Setup required',false);return}if(!token&&!restoreToken()){status('Tap Connect Google',false);return}busy=true;try{await ensureCreditCardSheets();const r=await Promise.all([readSheet('Income'),readSheet('Expenses','A1:O'),readSheet('Savings'),readSheet('Fast Add','A1:F'),readSheet("'Credit Cards'",'A1:O'),readSheet("'Card Bills'",'A1:N')]);data.income=parseLedger(r[0]);data.expense=parseLedger(r[1]);data.savings=parseLedger(r[2]);data.presets=parsePresets(r[3]);
    const hasFastAddRows=r[3].slice(1).some(row=>row.some(value=>value!==''&&value!==null&&value!==undefined));
    if(!hasFastAddRows){
      const starterPresets=[
        {name:'Auto',category:'Transport',amount:40},
        {name:'Cig',category:'Other',amount:70},
        {name:'Act Fibre',category:'Utilities and bills',amount:324},
        {name:'House Rent',category:'Rent and household',amount:8000},
        {name:'Rentomojo',category:'Rent and household',amount:707},
        {name:'Wishnet',category:'Utilities and bills',amount:589}
      ];
      for(const preset of starterPresets)await savePreset({...preset,enabled:true});
      data.presets=parsePresets(await readSheet('Fast Add','A1:F'));
      if(data.presets.length)toast('Your six earlier Fast Add toggles have been restored to Google Sheets.');
    }data.creditCards=parseCreditCards(r[4]);data.cardBills=parseCardBills(r[5]);let linkedNew=false;for(const c of data.creditCards.filter(x=>x.paymentType==='One-time')){if(!data.expense.some(x=>x.creditCardId===c.id)){await postCardPurchaseExpense(c);linkedNew=true}}if(linkedNew)data.expense=parseLedger(await readSheet('Expenses','A1:O'));await reconcileCardBills();$('sheetLink').href='https://docs.google.com/spreadsheets/d/'+cfg.spreadsheetId+'/edit';$('sheetLink').hidden=false;status('● Synced with Google Sheets');renderAll();if(!silent)toast('Google Sheets connected.')}catch(e){status('Sync error · refresh or reconnect',false);if(!silent)toast(e.message);console.error(e)}finally{busy=false}}
function dateParts(s){const d=new Date(s+'T12:00:00');if(isNaN(d))throw Error('Enter a valid date.');return {day:d.toLocaleDateString('en-IN',{weekday:'short'}),month:d.toLocaleDateString('en-IN',{month:'long',year:'numeric'}).replace(' ','-')}}
function ms(v){if(typeof v==='number')return Date.UTC(1899,11,30)+v*86400000;return Date.parse(v||'')||0}
async function saveRecord(rec){if(!tabs[rec.type])throw Error('Invalid transaction type.');if(!rec.source?.trim()||!rec.date||!(Number(rec.amount)>0))throw Error('Enter a description, date and positive amount.');const id=rec.id||crypto.randomUUID(),p=dateParts(rec.date),baseRow=[id,rec.source.trim(),rec.category||'Other',rec.date,p.day,p.month,Number(rec.amount),rec.type==='savings'?(rec.currentValue===''||rec.currentValue==null?Number(rec.amount):Number(rec.currentValue)):'',rec.notes||'',new Date().toISOString(),rec.deleted===true,rec.origin||'PWA'],row=rec.type==='expense'?[...baseRow,rec.paymentMethod||'Cash / UPI / Bank',rec.creditCardId||'',rec.installmentNo??'']:baseRow,tab=tabs[rec.type],width=rec.type==='expense'?'A:O':'A:L',rows=await readSheet(tab,rec.type==='expense'?'A1:O':'A1:L'),i=rows.findIndex((x,n)=>n>0&&String(x[0])===String(id));if(i>0){const base=Date.parse(rec.baseUpdatedAt||'')||0;if(base&&ms(rows[i][9])>base+1000)throw Error('This transaction changed in Google Sheets. Refresh and review it first.');await api('/values/'+encodeURIComponent(tab+'!A'+(i+1)+':'+(rec.type==='expense'?'O':'L')+(i+1))+'?valueInputOption=USER_ENTERED','PUT',{values:[row]})}else await api('/values/'+encodeURIComponent(tab+'!'+width)+':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS','POST',{values:[row]})}
async function saveCreditCardRow(card){
  const row=[card.id,card.card,card.paymentType,card.source,card.category,card.purchaseDate,Number(card.purchaseAmount),Number(card.emiTenure)||0,Number(card.monthlyEmi)||0,card.emiStartDate||'',Number(card.installmentsPosted)||0,card.notes||'',new Date().toISOString(),false,'PWA Credit Card'];
  const rows=await readSheet("'Credit Cards'",'A1:O');
  const index=rows.findIndex((x,n)=>n>0&&String(x[0])===String(card.id));
  if(index>0)await api('/values/'+encodeURIComponent("'Credit Cards'!A"+(index+1)+":O"+(index+1))+'?valueInputOption=USER_ENTERED','PUT',{values:[row]});
  else await api('/values/'+encodeURIComponent("'Credit Cards'!A:O")+':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS','POST',{values:[row]});
}
async function postCardPurchaseExpense(card){
  return saveRecord({type:'expense',id:'cc-'+card.id+'-purchase',source:card.source,category:card.category,date:card.purchaseDate,amount:card.purchaseAmount,notes:'One-time card purchase · '+card.card+' · Card record '+card.id,paymentMethod:card.card+' Credit Card',creditCardId:card.id,installmentNo:'',origin:'Credit Card'});
}
async function postCardEmiToExpenses(id){
  const card=data.creditCards.find(x=>x.id===id);if(!card||card.paymentType!=='EMI')return;
  if(card.installmentsPosted>=card.emiTenure){toast('All EMI charges have already been posted to Expenses.');return}
  const next=card.installmentsPosted+1,chargeDate=addMonthsToDate(card.emiStartDate,next-1);
  if(!chargeDate){toast('Please check the first EMI date for this purchase.');return}
  if(chargeDate>today()){toast('The next EMI charge is scheduled for '+formatShortDate(chargeDate)+'. It is not due to be posted yet.');return}
  if(!confirm('Post EMI '+next+' of '+card.emiTenure+' for '+money(card.monthlyEmi)+' to Expenses dated '+formatShortDate(chargeDate)+'? This adds the charge to its 17th–16th statement cycle. It does NOT mark the credit card bill as paid.'))return;
  const expenseId='cc-'+card.id+'-emi-'+next;
  await saveRecord({type:'expense',id:expenseId,source:card.source+' (EMI '+next+'/'+card.emiTenure+')',category:card.category,date:chargeDate,amount:card.monthlyEmi,notes:'Credit card EMI charge '+next+'/'+card.emiTenure+' · Purchase '+card.id,paymentMethod:card.card+' Credit Card',creditCardId:card.id,installmentNo:next,origin:'Credit Card EMI'});
  card.installmentsPosted=next;
  await saveCreditCardRow(card);
  await loadData(true);
  toast('EMI charge added to Expenses and the relevant statement cycle.');
}
async function addCreditCardPurchase(event){
  event.preventDefault();
  const form=$('creditCardForm'),v=Object.fromEntries(new FormData(form)),type=v.paymentType,amount=Number(v.purchaseAmount);
  if(!v.source?.trim()||!v.purchaseDate||!(amount>0)){toast('Enter a description, purchase date and valid amount.');return}
  const tenure=type==='EMI'?Number(v.emiTenure):0,monthly=type==='EMI'?Number(v.monthlyEmi):0;
  if(type==='EMI'&&(!tenure||!(monthly>0)||!v.emiStartDate)){toast('For EMI, enter the tenure, monthly instalment and first EMI date.');return}
  const card={id:crypto.randomUUID(),card:v.card,paymentType:type,source:v.source.trim(),category:v.category||'Other expenses',purchaseDate:v.purchaseDate,purchaseAmount:amount,emiTenure:tenure,monthlyEmi:monthly,emiStartDate:v.emiStartDate||'',installmentsPosted:0,notes:v.notes||''};
  const btn=$('saveCardPurchaseBtn');btn.disabled=true;btn.textContent='Saving…';
  try{
    await saveCreditCardRow(card);
    if(type==='One-time')await postCardPurchaseExpense(card);
    form.reset();form.elements.purchaseDate.value=today();form.elements.emiStartDate.value=today();form.elements.emiTenure.value='12';$('monthlyEmiInput').dataset.manual='false';$('emiFields').hidden=true;
    await loadData(true);navigate('creditCards');toast(type==='One-time'?'Purchase saved and linked to Expenses.':'EMI purchase saved. Post each EMI charge when it appears on your statement.');
  }catch(err){toast(err.message||'Could not save the credit card purchase.');console.error(err);await loadData(true)}
  finally{btn.disabled=false;btn.textContent='Save Purchase'}
}

async function savePreset(p){const rows=await readSheet('Fast Add','A1:F'),id=p.id||crypto.randomUUID(),row=[id,p.name,p.category||'Other expenses',Number(p.amount),p.enabled!==false,new Date().toISOString()],i=rows.findIndex((x,n)=>n>0&&String(x[0])===String(id));if(i>0)await api('/values/'+encodeURIComponent('Fast Add!A'+(i+1)+':F'+(i+1))+'?valueInputOption=USER_ENTERED','PUT',{values:[row]});else await api('/values/'+encodeURIComponent('Fast Add!A:F')+':append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS','POST',{values:[row]})}
async function removePreset(id){const rows=await readSheet('Fast Add','A1:F'),i=rows.findIndex((x,n)=>n>0&&String(x[0])===String(id));if(i>0){rows[i][4]=false;rows[i][5]=new Date().toISOString();await api('/values/'+encodeURIComponent('Fast Add!A'+(i+1)+':F'+(i+1))+'?valueInputOption=USER_ENTERED','PUT',{values:[rows[i]]})}}
function addDaysToDate(dateText,days){const d=new Date(dateText+'T12:00:00');if(isNaN(d))return '';d.setDate(d.getDate()+days);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function isSalaryEntry(row){return /\bsalary\b/i.test(String(row.source||''))||normalizeHeader(row.category)==='salary'}
function salaryCyclePeriods(){
  const salaryDates=[...new Set(data.income.filter(isSalaryEntry).map(row=>row.date).filter(date=>/^\d{4}-\d{2}-\d{2}$/.test(date)))].sort();
  if(!salaryDates.length)return [];
  const transactionDates=[...data.income,...data.expense,...data.savings].map(row=>row.date).filter(date=>/^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
  const periods=[],firstSalary=salaryDates[0],before=transactionDates.filter(date=>date<firstSalary);
  if(before.length){
    const start=before[0],end=addDaysToDate(firstSalary,-1);
    if(start<=end)periods.push({id:'before-'+firstSalary,start,end,salaryBased:true,preSalary:true});
  }
  salaryDates.forEach((start,index)=>{
    if(start>today())return;
    const next=salaryDates[index+1]||'',end=next?addDaysToDate(next,-1):today();
    if(end<start)return;
    periods.push({id:'salary-'+start,start,end,salaryBased:true,preSalary:false});
  });
  return periods;
}
function calendarMonthPeriod(dateText){
  const d=new Date(dateText+'T12:00:00');if(isNaN(d))return null;
  const start=new Date(d.getFullYear(),d.getMonth(),1),end=new Date(d.getFullYear(),d.getMonth()+1,0);
  const iso=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
  return {id:'calendar-'+iso(start),start:iso(start),end:iso(end),salaryBased:false,preSalary:false};
}
function reportPeriodFor(dateText){
  const cycles=salaryCyclePeriods(),selected=cycles.find(cycle=>dateText>=cycle.start&&dateText<=cycle.end);
  if(selected)return {...selected,cycles};
  const fallback=calendarMonthPeriod(dateText)||calendarMonthPeriod(today());
  return {...fallback,cycles,rangeNote:cycles.length?'No Salary entry covers this date':'Add an Income entry named Salary to start salary-based cycles'};
}
function rowsInPeriod(rows,period){return rows.filter(row=>String(row.date||'')>=period.start&&String(row.date||'')<=period.end)}
function periodDisplayDate(dateText){return formatShortDate(dateText)}
function cycleChartLabel(period){
  const short=date=>{const d=new Date(date+'T12:00:00');return d.toLocaleDateString('en-IN',{day:'numeric',month:'short'})};
  return short(period.start)+'–'+short(period.end);
}
function recentCalendarPeriods(period){
  const d=new Date(period.start+'T12:00:00'),out=[];
  for(let offset=-2;offset<=0;offset++){
    const month=new Date(d.getFullYear(),d.getMonth()+offset,1),start=new Date(month.getFullYear(),month.getMonth(),1),end=new Date(month.getFullYear(),month.getMonth()+1,0);
    const iso=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
    out.push({start:iso(start),end:iso(end),name:month.toLocaleDateString('en-IN',{month:'short'})});
  }
  return out;
}
function total(rows){return rows.reduce((a,x)=>a+(Number(x.amount)||0),0)}
function renderDashboard(){
  const period=reportPeriodFor(data.reportDate||today()),i=rowsInPeriod(data.income,period),e=rowsInPeriod(data.expense,period),s=rowsInPeriod(data.savings,period);
  const incomeTotal=total(i),expenseTotal=total(e),netSavings=incomeTotal-expenseTotal,savingsRate=incomeTotal?netSavings/incomeTotal*100:0;
  $('periodSubtitle').textContent=periodDisplayDate(period.start)+' – '+periodDisplayDate(period.end)+' · '+(period.salaryBased?'Salary cycle':period.cycles.length?'Calendar month · no Salary row for this date':'Calendar month · add a Salary row to start');
  $('quarterLabel').textContent=period.salaryBased?(period.preSalary?'PRE-SALARY':'PAY CYCLE'):'CALENDAR';
  const dateNote=period.rangeNote||'';
  if($('monthFilter'))$('monthFilter').title=dateNote||'Choose any date to view the salary cycle containing it.';
  $('sumIncome').textContent=money(incomeTotal);
  $('sumExpenses').textContent=money(expenseTotal);
  $('sumSavings').textContent=money(netSavings);
  $('sumCashBalance').textContent=savingsRate.toFixed(1)+'%';
  $('incomeMeta').textContent=i.length+' deposits in this cycle';
  $('expensesMeta').textContent=e.length+' transactions in this cycle';
  $('netSavingsMeta').textContent=netSavings<0?'Expenses exceed income':'Income remaining after expenses';

  const categoryTotals={};
  e.forEach(x=>{categoryTotals[x.category]=(categoryTotals[x.category]||0)+(Number(x.amount)||0)});
  const pairs=Object.entries(categoryTotals).sort((a,b)=>b[1]-a[1]);
  const palette=['#3478e5','#f59e0b','#12a4d8','#64748b','#f97316','#16a36f','#8b5cf6','#ec4899','#14b8a6','#a855f7','#84a04b'];
  const slices=[];let cursor=0;
  pairs.forEach((pair,index)=>{const pct=expenseTotal?pair[1]/expenseTotal*100:0,finish=cursor+pct;slices.push(palette[index%palette.length]+' '+cursor.toFixed(2)+'% '+finish.toFixed(2)+'%');cursor=finish});
  $('expenseDonut').style.background=slices.length?'conic-gradient('+slices.join(',')+')':'conic-gradient(#e2e8f0 0 100%)';
  $('donutTotal').textContent=money(expenseTotal);
  const legendPairs=pairs.slice(0,7).map((p,index)=>({name:p[0],value:p[1],color:palette[index%palette.length]}));
  if(pairs.length>7){const rest=pairs.slice(7).reduce((sum,p)=>sum+p[1],0);legendPairs.push({name:'Other categories',value:rest,color:palette[7]})}
  $('expenseLegend').innerHTML=legendPairs.length?legendPairs.map(p=>'<span class="legend-item"><i class="legend-swatch" style="background:'+p.color+'"></i><span class="legend-name">'+esc(p.name)+'</span></span>').join(''):'<span class="muted">No expenses for this pay cycle yet.</span>';

  const comparisonPeriods=period.salaryBased?period.cycles.slice(0,period.cycles.findIndex(cycle=>cycle.id===period.id)+1).slice(-3):recentCalendarPeriods(period);
  const comparisons=comparisonPeriods.map(cycle=>({name:period.salaryBased?cycleChartLabel(cycle):cycle.name,income:total(rowsInPeriod(data.income,cycle)),expense:total(rowsInPeriod(data.expense,cycle))}));
  const maxMonth=Math.max(1,...comparisons.map(x=>Math.max(x.income,x.expense)));
  const shortMoney=n=>n>=1000000?'₹'+(n/1000000).toFixed(1)+'m':n>=1000?'₹'+(n/1000).toFixed(1)+'k':'₹'+Math.round(n).toLocaleString('en-IN');
  if($('monthChartTitle'))$('monthChartTitle').textContent=period.salaryBased?'Recent salary cycles':'Recent calendar months';
  $('monthChart').innerHTML='<div class="month-chart-plot">'+comparisons.map(m=>'<div class="month-group"><div class="month-bars"><div class="chart-column income-bar" style="height:'+Math.max(2,m.income/maxMonth*100)+'%"><span>'+shortMoney(m.income)+'</span></div><div class="chart-column expense-bar" style="height:'+Math.max(2,m.expense/maxMonth*100)+'%"><span>'+shortMoney(m.expense)+'</span></div></div><span class="month-label">'+esc(m.name)+'</span></div>').join('')+'</div>';

  const top=pairs.slice(0,3);
  $('topCategories').innerHTML=top.length?top.map(([name,value],index)=>{const pct=expenseTotal?value/expenseTotal*100:0;return '<article class="top-category-card"><span class="rank-badge">#'+(index+1)+'</span><div><div class="top-category-name">'+esc(name)+'</div><div class="top-category-amount">'+money(value)+' <span class="top-category-percent">('+pct.toFixed(1)+'%)</span></div><div class="top-category-track"><div class="top-category-fill" style="width:'+pct+'%"></div></div></div></article>'}).join(''):'<div class="empty-card">No expenses recorded for this pay cycle yet.</div>';

  const maxCategory=pairs[0]?.[1]||1;
  $('expenseBreakdown').innerHTML=pairs.length?pairs.map(([name,value])=>'<div class="bar-row"><span>'+esc(name)+'</span><div class="bar-track"><div class="bar-fill" style="width:'+value/maxCategory*100+'%"></div></div><span class="bar-amount">'+money(value)+'</span></div>').join(''):'No expenses for this pay cycle yet.';
  const contributed=total(s),currentValue=s.reduce((sum,row)=>sum+(Number(row.currentValue===''?row.amount:row.currentValue)||0),0),gain=currentValue-contributed;
  $('savingsOverview').innerHTML=s.length?'<div class="bar-row"><span>Contributed</span><span></span><span class="bar-amount">'+money(contributed)+'</span></div><div class="bar-row"><span>Current value</span><span></span><span class="bar-amount">'+money(currentValue)+'</span></div><div class="bar-row"><span>Gain / loss</span><span></span><span class="bar-amount">'+money(gain)+'</span></div>':'No savings recorded for this pay cycle yet.';
}function renderTables(){[['income','incomeTableBody',false],['expense','expensesTableBody',false],['savings','savingsTableBody',true]].forEach(([type,id,sav])=>{const body=$(id),rows=data[type].slice().sort((x,y)=>(y.date||'').localeCompare(x.date||''));if(!rows.length){body.innerHTML='<tr><td colspan="'+(sav?9:type==='expense'?9:8)+'" class="empty">No records yet.</td></tr>';return}body.innerHTML=rows.map((r,i)=>{const cur=Number(r.currentValue===''?r.amount:r.currentValue)||0,g=cur-r.amount;return '<tr><td>'+(rows.length-i)+'</td><td>'+esc(r.source)+'</td><td>'+esc(r.category)+'</td><td>'+esc(r.date)+'</td><td>'+esc(r.day)+'</td><td class="amount">'+money(r.amount)+'</td>'+(sav?'<td class="amount">'+money(cur)+'</td><td class="amount">'+money(g)+'</td>':'<td>'+esc(r.month)+'</td>')+(type==='expense'?'<td>'+esc(r.paymentMethod||'—')+'</td>':'')+'<td><button class="btn btn-small edit-row" data-t="'+type+'" data-i="'+esc(r.id)+'">Edit</button> <button class="btn btn-small btn-danger del-row" data-t="'+type+'" data-i="'+esc(r.id)+'">Delete</button></td></tr>'}).join('');body.querySelectorAll('.edit-row').forEach(b=>b.onclick=()=>editRow(b.dataset.t,b.dataset.i));body.querySelectorAll('.del-row').forEach(b=>b.onclick=()=>deleteRow(b.dataset.t,b.dataset.i))})}function renderPresets(){const el=$('fastAddGrid');el.innerHTML=data.presets.length?data.presets.map(p=>'<div class="check-card"><label><strong>'+esc(p.name)+'</strong><span class="txt-red">−'+money(p.amount)+'</span><span class="notice">'+esc(p.category)+'</span><button class="btn btn-small btn-danger remove-preset" data-i="'+esc(p.id)+'">Remove</button></label><input type="checkbox" class="fast-check" data-i="'+esc(p.id)+'"></div>').join(''):'<div class="notice">No quick-add items yet.</div>';el.querySelectorAll('.remove-preset').forEach(b=>b.onclick=async()=>{if(confirm('Remove this quick-add item?'))try{await removePreset(b.dataset.i);await loadData(true)}catch(e){toast(e.message)}})}
function addMonthsToDate(dateText,months){if(!dateText)return '';const d=new Date(dateText+'T12:00:00');if(isNaN(d))return '';const day=d.getDate(),target=new Date(d.getFullYear(),d.getMonth()+months,1),last=new Date(target.getFullYear(),target.getMonth()+1,0).getDate();target.setDate(Math.min(day,last));return target.getFullYear()+'-'+String(target.getMonth()+1).padStart(2,'0')+'-'+String(target.getDate()).padStart(2,'0')}
function renderCreditCards(){
  const period=reportPeriodFor(data.reportDate||today()),qExpenses=rowsInPeriod(data.expense,period);
  const spendFor=card=>total(qExpenses.filter(x=>x.paymentMethod===card+' Credit Card'));
  $('axisSpend').textContent=money(spendFor('AXIS'));$('iciciSpend').textContent=money(spendFor('ICICI'));$('hdfcSpend').textContent=money(spendFor('HDFC'));
  $('monthlyEmiTotal').textContent=money(data.creditCards.filter(c=>c.paymentType==='EMI'&&c.installmentsPosted<c.emiTenure).reduce((sum,c)=>sum+c.monthlyEmi,0));
  const body=$('creditCardsTableBody'),rows=data.creditCards.slice().sort((a,b)=>(b.purchaseDate||'').localeCompare(a.purchaseDate||''));
  if(!rows.length)body.innerHTML='<tr><td colspan="10" class="empty">No credit card purchases yet. Add an AXIS, ICICI or HDFC transaction above.</td></tr>';
  else{
    body.innerHTML=rows.map(c=>{
      const posted=Math.min(c.installmentsPosted,c.emiTenure),remaining=Math.max(0,c.emiTenure-posted),outstanding=c.paymentType==='EMI'?remaining*c.monthlyEmi:0,nextDate=c.paymentType==='EMI'&&remaining?addMonthsToDate(c.emiStartDate,posted):'—';
      const linked=data.expense.some(x=>x.creditCardId===c.id),type=c.paymentType==='EMI'?'EMI':'One-time',plan=c.paymentType==='EMI'?money(c.monthlyEmi)+' × '+c.emiTenure:'—',postedText=c.paymentType==='EMI'?posted+'/'+c.emiTenure:'—',outstandingText=c.paymentType==='EMI'?money(outstanding):'—';
      const canPost=c.paymentType==='EMI'&&remaining&&nextDate!=='—'&&nextDate<=today();
      const action=c.paymentType==='EMI'?(remaining?(canPost?'<button class="btn btn-small btn-green post-card-emi" data-i="'+esc(c.id)+'">Post EMI '+(posted+1)+' to Expenses</button>':'<span class="card-linked-status pending">Next EMI '+formatShortDate(nextDate)+'</span>'):'<span class="card-linked-status">All EMIs posted</span>'):(linked?'<span class="card-linked-status">✓ Linked to Expenses</span>':'<span class="card-linked-status pending">Link pending</span>');
      return '<tr><td><strong>'+esc(c.card)+'</strong></td><td>'+type+'</td><td>'+esc(c.source)+'</td><td>'+esc(c.purchaseDate)+'</td><td class="amount">'+money(c.purchaseAmount)+'</td><td>'+plan+'</td><td>'+postedText+'</td><td class="amount">'+outstandingText+'</td><td>'+esc(nextDate==='—'?'—':formatShortDate(nextDate))+'</td><td>'+action+'</td></tr>';
    }).join('');
    body.querySelectorAll('.post-card-emi').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{await postCardEmiToExpenses(btn.dataset.i)}catch(err){toast(err.message||'Could not post EMI charge.');console.error(err)}finally{btn.disabled=false}});
  }
  renderCardBills();
}
function paymentWindowLabel(b){return formatShortDate(b.paymentStart)+' – '+formatShortDate(b.paymentEnd)}
function renderCardBills(){
  const body=$('cardBillsTableBody'),select=$('billSelect'),rows=data.cardBills.slice().sort((a,b)=>(b.statementDate||'').localeCompare(a.statementDate||''));
  const previous=select.value;
  select.innerHTML=rows.length?'<option value="">Select a statement…</option>'+rows.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.card+' · Statement '+formatShortDate(b.statementDate)+' · Pay '+paymentWindowLabel(b))+'</option>').join(''):'<option value="">No statements yet</option>';
  if(rows.some(b=>b.id===previous))select.value=previous;
  if(!rows.length){body.innerHTML='<tr><td colspan="10" class="empty">No statements yet. Credit card purchases are grouped after the 16th statement closing date.</td></tr>';return}
  body.innerHTML=rows.map(b=>{
    const status=cardBillStatus(b),statusClass=status==='Paid'?'bill-paid':status==='Paid late'?'bill-late':status==='Overdue'?'bill-overdue':status==='Partially paid'?'bill-partial':'bill-upcoming';
    return '<tr><td><strong>'+esc(b.card)+'</strong></td><td>'+formatShortDate(b.cycleStart)+' – '+formatShortDate(b.cycleEnd)+'</td><td>'+formatShortDate(b.statementDate)+'</td><td class="amount">'+money(b.trackedExpenses)+'</td><td class="amount">'+money(b.statementAmount)+'</td><td>'+paymentWindowLabel(b)+'</td><td class="amount">'+money(b.amountPaid)+'</td><td>'+formatShortDate(b.paymentDate)+'</td><td><span class="bill-status '+statusClass+'">'+status+'</span></td><td><button class="btn btn-small edit-bill-payment" data-i="'+esc(b.id)+'">Update payment</button></td></tr>';
  }).join('');
  body.querySelectorAll('.edit-bill-payment').forEach(btn=>btn.onclick=()=>populateBillPaymentForm(btn.dataset.i));
  if(!select.value&&rows.length)select.value=rows[0].id;
  if(select.value)populateBillPaymentForm(select.value,false);
}
function populateBillPaymentForm(id,focus=false){
  const bill=data.cardBills.find(x=>x.id===id);if(!bill)return;
  $('billSelect').value=bill.id;$('billStatementAmount').value=Number(bill.statementAmount)||Number(bill.trackedExpenses)||'';
  $('billAmountPaid').value=Number(bill.amountPaid)||0;$('billPaymentDate').value=bill.paymentDate||'';
  $('billPaymentNotes').value=bill.notes||'';
  if(focus)$('cardBillPaymentForm').scrollIntoView({behavior:'smooth',block:'center'});
}
async function saveCardBillPayment(event){
  event.preventDefault();
  const v=Object.fromEntries(new FormData($('cardBillPaymentForm'))),bill=data.cardBills.find(x=>x.id===v.billId);
  if(!bill){toast('Select a statement first.');return}
  const statementAmount=Number(v.statementAmount),amountPaid=Number(v.amountPaid);
  if(!(statementAmount>0)||amountPaid<0){toast('Enter a valid statement amount and amount paid.');return}
  if(amountPaid>statementAmount+.005){toast('Total paid cannot exceed the statement amount.');return}
  if(amountPaid>0&&!v.paymentDate){toast('Enter the date the bill payment was made.');return}
  bill.statementAmount=statementAmount;bill.amountPaid=amountPaid;bill.paymentDate=amountPaid>0?v.paymentDate:'';bill.notes=v.notes||'';bill.status=cardBillStatus(bill);
  const btn=$('saveBillPaymentBtn');btn.disabled=true;btn.textContent='Saving…';
  try{await saveCardBill(bill);await loadData(true);populateBillPaymentForm(bill.id);toast('Card bill payment saved. No duplicate expense was created.')}
  catch(err){toast(err.message||'Could not save card bill payment.');console.error(err)}
  finally{btn.disabled=false;btn.textContent='Save Bill Payment'}
}

const REMINDER_PREFIX='finance-payment-reminder-';
function reminderIsDismissed(key){try{return localStorage.getItem(REMINDER_PREFIX+key)==='1'}catch(e){return false}}
function duePaymentReminders(){
  const [year,month,day]=today().split('-').map(Number),monthKey=year+'-'+String(month).padStart(2,'0');
  const sipAmounts=[500,1000,1000,1000,4000],sipTotal=sipAmounts.reduce((sum,n)=>sum+n,0),rent=8000,internet=324+589,applianceRental=707;
  const items=[
    {key:monthKey+'-day-1',day:1,when:'1st of every month',title:'SIPs, rent and recurring bills',amount:sipTotal+rent+internet+applianceRental,detail:'Five SIPs: ₹500 + ₹1,000 + ₹1,000 + ₹1,000 + ₹4,000 = '+money(sipTotal)+'. House rent '+money(rent)+', internet '+money(internet)+', washing machine + fridge rental '+money(applianceRental)+'.'},
    {key:monthKey+'-day-2',day:2,when:'2nd of every month',title:'Electricity bill',amount:625,detail:'Approximate amount based on the recent budget estimate you shared.'},
    {key:monthKey+'-day-5',day:5,when:'5th of every month',title:'PPF contribution',amount:5000,detail:'Monthly PPF deposit.'}
  ];
  return items.filter(item=>day>=item.day&&!reminderIsDismissed(item.key)).map(item=>({...item,dueToday:day===item.day}));
}
function checkPaymentReminders(){
  const modal=$('paymentReminderModal'),container=$('paymentReminderItems');
  if(!modal||!container)return;
  const items=duePaymentReminders();
  if(!items.length){modal.hidden=true;return}
  const [year,month]=today().split('-').map(Number);
  $('paymentReminderMonth').textContent=new Date(year,month-1,1).toLocaleDateString('en-IN',{month:'long',year:'numeric'});
  container.innerHTML=items.map(item=>'<article class="payment-reminder-item"><div class="payment-reminder-copy"><span class="payment-reminder-date">'+(item.dueToday?'DUE TODAY':item.when.toUpperCase())+'</span><h3>'+esc(item.title)+'</h3><p>'+esc(item.detail)+'</p></div><strong class="payment-reminder-amount">'+money(item.amount)+'</strong></article>').join('');
  modal.dataset.reminderKeys=items.map(item=>item.key).join(',');
  modal.hidden=false;
}
function closePaymentReminder(acknowledge){
  const modal=$('paymentReminderModal');
  if(acknowledge){try{String(modal.dataset.reminderKeys||'').split(',').filter(Boolean).forEach(key=>localStorage.setItem(REMINDER_PREFIX+key,'1'))}catch(e){console.warn('Could not save reminder dismissal.',e)}}
  modal.hidden=true;
}

function renderAll(){renderDashboard();renderTables();renderPresets();renderCreditCards()}
function navigate(tab){document.querySelectorAll('.tab-page').forEach(x=>x.classList.remove('active-page'));document.querySelectorAll('.tab-trigger').forEach(x=>x.classList.toggle('active-tab',x.dataset.tab===tab));$('tabContent'+tab)?.classList.add('active-page')}
function editRow(type,id){const r=data[type].find(x=>x.id===id);if(!r)return;const f=$(type+'Form');['source','category','date','amount','notes','currentValue','paymentMethod'].forEach(k=>{if(f.elements[k])f.elements[k].value=r[k]??''});data.editing[type]={id:r.id,updatedAt:r.updatedAt,creditCardId:r.creditCardId||'',installmentNo:r.installmentNo||''};f.querySelector('[type=submit]').textContent='Update Row';navigate(type);f.scrollIntoView({behavior:'smooth',block:'start'})}
async function deleteRow(type,id){const r=data[type].find(x=>x.id===id);if(!r||!confirm('Delete this transaction? It will remain in Google Sheets as deleted.'))return;try{await saveRecord({...r,type,baseUpdatedAt:r.updatedAt,deleted:true,origin:'PWA'});await loadData(true);toast('Transaction deleted.')}catch(e){toast(e.message)}}
async function submitForm(type,e){e.preventDefault();const f=$(type+'Form'),v=Object.fromEntries(new FormData(f)),edit=data.editing[type],r={type,id:edit?.id,baseUpdatedAt:edit?.updatedAt,source:v.source,category:v.category,date:v.date,amount:Number(v.amount),currentValue:type==='savings'?(v.currentValue===''?Number(v.amount):Number(v.currentValue)):'',notes:v.notes||'',paymentMethod:type==='expense'?(v.paymentMethod||'Cash / UPI / Bank'):'',creditCardId:edit?.creditCardId||'',installmentNo:edit?.installmentNo||'',origin:'PWA'},btn=f.querySelector('[type=submit]');btn.disabled=true;btn.textContent='Saving…';try{await saveRecord(r);f.reset();f.elements.date.value=today();if(type==='expense'&&f.elements.paymentMethod)f.elements.paymentMethod.value='Cash / UPI / Bank';delete data.editing[type];btn.textContent='Insert Row';if(type==='income'&&isSalaryEntry(r)){data.reportDate=today();$('monthFilter').value=data.reportDate}await loadData(true);toast(type==='income'&&isSalaryEntry(r)?'Salary saved. Dashboard now starts from the salary date.':'Saved to Google Sheets.')}catch(err){toast(err.message);await loadData(true)}finally{btn.disabled=false}}
function parseCSV(text){const out=[];let row=[],f='',q=false;for(let i=0;i<text.length;i++){const c=text[i],n=text[i+1];if(c==='"'&&q&&n==='"'){f+='"';i++}else if(c==='"')q=!q;else if(c===','&&!q){row.push(f);f=''}else if((c==='\n'||c==='\r')&&!q){if(c==='\r'&&n==='\n')i++;row.push(f);if(row.some(x=>x.trim()))out.push(row);row=[];f=''}else f+=c}row.push(f);if(row.some(x=>x.trim()))out.push(row);return out}
function csvDate(v){v=String(v||'').trim();if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v;const m=v.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);if(m)return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');const d=new Date(v);return isNaN(d)?'':d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function normalizeHeader(v){return String(v??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()}
function findHeaderColumn(headers,aliases){
  const names=headers.map(normalizeHeader);
  for(const alias of aliases){const i=names.findIndex(n=>n===alias);if(i>=0)return i}
  for(const alias of aliases){const i=names.findIndex(n=>n.includes(alias));if(i>=0)return i}
  return -1;
}
function findStatementHeader(rows){
  for(let i=0;i<Math.min(rows.length,35);i++){
    const h=(rows[i]||[]).map(normalizeHeader);
    const date=findHeaderColumn(h,['transaction date','txn date','trans date','date','value date','posting date']);
    const debit=findHeaderColumn(h,['debit amount','amount debited','withdrawal amount','withdrawals','withdrawal','debit','dr amount']);
    const credit=findHeaderColumn(h,['credit amount','amount credited','deposit amount','deposits','deposit','credit','cr amount']);
    const amount=findHeaderColumn(h,['transaction amount','txn amount','amount']);
    const description=findHeaderColumn(h,['transaction description','description','narration','particulars','particular','transaction details','details','remarks','merchant','payee']);
    if(date>=0&&(debit>=0||credit>=0||amount>=0))return {row:i,date,debit,credit,amount,description,type:findHeaderColumn(h,['transaction type','dr cr','type','indicator'])};
  }
  return null;
}
function parseStatementDate(value){
  if(value instanceof Date&&!isNaN(value)){return value.getFullYear()+'-'+String(value.getMonth()+1).padStart(2,'0')+'-'+String(value.getDate()).padStart(2,'0')}
  if(typeof value==='number'&&value>20000&&value<80000){const d=new Date(Date.UTC(1899,11,30)+value*86400000);return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0')}
  const s=String(value??'').trim();if(!s)return '';
  let m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if(m)return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
  m=s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if(m){let year=Number(m[3]);if(year<100)year+=year<70?2000:1900;return year+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')}
  m=s.match(/^(\d{1,2})[\s-]([A-Za-z]{3,})[\s,-]+(\d{2,4})$/);
  if(m){let year=Number(m[3]);if(year<100)year+=year<70?2000:1900;const month=new Date(m[2]+' 1, 2000').getMonth();if(!isNaN(month))return year+'-'+String(month+1).padStart(2,'0')+'-'+m[1].padStart(2,'0')}
  return csvDate(s);
}
function statementAmount(value){
  if(typeof value==='number')return value;
  const s=String(value??'').trim();if(!s)return 0;
  const negative=/^\s*\(.*\)\s*$/.test(s)||/^\s*-/.test(s)||/\bDR\b/i.test(s);
  const digits=s.replace(/[₹,\s]/g,'').replace(/[^0-9.]/g,'');
  const n=Number(digits);return Number.isFinite(n)?(negative?-n:n):0;
}
function parseStatementRows(inputRows,origin){
  const rows=inputRows.map(r=>Array.isArray(r)?r:[]),layout=findStatementHeader(rows);
  if(!layout)throw Error('I could not identify the statement columns. Please use a file with Date, Description/Narration and Debit/Credit or Amount column headings.');
  const out=[];
  for(const row of rows.slice(layout.row+1)){
    const date=parseStatementDate(row[layout.date]);if(!date)continue;
    const source=layout.description>=0?String(row[layout.description]??'').trim():'Bank transaction';
    const typeText=(layout.type>=0?String(row[layout.type]??''):'')+' '+String(row[layout.amount>=0?layout.amount:layout.debit>=0?layout.debit:layout.credit]??'')+' '+source;
    if(layout.debit>=0||layout.credit>=0){
      const debit=layout.debit>=0?Math.abs(statementAmount(row[layout.debit])):0;
      const credit=layout.credit>=0?Math.abs(statementAmount(row[layout.credit])):0;
      if(debit>0)out.push({type:'expense',source:source||'Bank withdrawal',category:'Other expenses',date,amount:debit,origin});
      if(credit>0)out.push({type:'income',source:source||'Bank deposit',category:'Misc',date,amount:credit,origin});
    }else{
      const raw=row[layout.amount],signed=statementAmount(raw);if(!signed)continue;
      const isCredit=/\b(cr|credit|deposit|deposited|refund|interest credited)\b/i.test(typeText)&&!/\b(dr|debit|withdrawal)\b/i.test(typeText);
      const isDebit=/\b(dr|debit|withdrawal|withdrawn|purchase)\b/i.test(typeText)||signed<0;
      const income=(isCredit&&!isDebit&&signed>0)||(!isDebit&&!isCredit&&layout.type<0&&signed>0);
      out.push({type:income?'income':'expense',source:source||'Bank transaction',category:income?'Misc':'Other expenses',date,amount:Math.abs(signed),origin});
    }
  }
  if(!out.length)throw Error('No dated transactions with non-zero debit or credit amounts were found in this file.');
  return out;
}
async function excelStatementRows(file){
  let XLSX;
  try{XLSX=await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs')}
  catch(e){throw Error('Could not load the Excel reader. Check your internet connection and try again.')}
  const workbook=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});
  let best=null,bestCount=0;
  for(const name of workbook.SheetNames){
    const rows=XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,raw:false,defval:''});
    const header=findStatementHeader(rows);if(!header)continue;
    const count=rows.slice(header.row+1).filter(row=>parseStatementDate(row[header.date])).length;
    if(count>bestCount){best=rows;bestCount=count}
  }
  if(!best)throw Error('No worksheet contains recognizable Date and Amount/Debit/Credit headings.');
  return best;
}
async function pdfStatementRows(file){
  let pdfjs;
  try{pdfjs=await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.mjs')}
  catch(e){throw Error('Could not load the PDF reader. Check your internet connection and try again.')}
  pdfjs.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/pdf.worker.mjs';
  const pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
  const output=[['Date','Description','Debit','Credit','Amount','Type']];
  let extracted=0;const fallbackLines=[];
  for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
    const page=await pdf.getPage(pageNo),content=await page.getTextContent();
    const items=(content.items||[]).filter(x=>x.str&&x.str.trim()).map(x=>({str:x.str.trim(),x:x.transform?.[4]||0,y:x.transform?.[5]||0}));
    items.sort((a,b)=>b.y-a.y||a.x-b.x);
    const lines=[];
    for(const item of items){let line=lines.find(x=>Math.abs(x.y-item.y)<3);if(!line){line={y:item.y,items:[]};lines.push(line)}line.items.push(item)}
    lines.sort((a,b)=>b.y-a.y);
    fallbackLines.push(...lines.map(line=>line.items.sort((a,b)=>a.x-b.x).map(x=>x.str).join(' ')));
    const roleOf=text=>{
      const n=normalizeHeader(text);
      if(n.includes('value date')||n==='val date'||n.includes('balance'))return 'ignore';
      if(n.includes('chq')||n.includes('cheque')||n.includes('ref no')||n.includes('reference'))return 'ignore';
      if(n.includes('withdraw')||n==='debit'||n.includes('debit amount')||n.includes('dr amount'))return 'debit';
      if(n.includes('deposit')||n==='credit'||n.includes('credit amount')||n.includes('cr amount'))return 'credit';
      if(n.includes('narration')||n.includes('description')||n.includes('particular')||n==='details'||n==='remarks')return 'description';
      if(n.includes('date'))return 'date';
      if(n==='amount'||n.includes('transaction amount'))return 'amount';
      if(n==='type'||n==='dr cr'||n==='transaction type')return 'type';
      return '';
    };
    const headerLine=lines.find(line=>{
      const text=line.items.map(x=>x.str).join(' ').toLowerCase();
      return /date/.test(text)&&/(narration|description|particular|details)/.test(text)&&/(debit|withdrawal|credit|deposit|amount)/.test(text);
    });
    if(!headerLine)continue;
    const anchors=headerLine.items.map(item=>({x:item.x,role:roleOf(item.str)})).filter(a=>a.role).sort((a,b)=>a.x-b.x);
    const unique=anchors.filter((a,i,arr)=>i===0||a.role!==arr[i-1].role);
    const relevant=unique.filter(a=>['date','description','debit','credit','amount','type','ignore'].includes(a.role));
    if(!relevant.some(a=>a.role==='date')||!relevant.some(a=>a.role==='description'))continue;
    for(const line of lines){
      if(line.y>=headerLine.y-2)continue;
      const cells={date:[],description:[],debit:[],credit:[],amount:[],type:[]};
      for(const item of line.items){
        let anchor=null;
        for(const a of relevant){if(item.x>=a.x-8)anchor=a;else break}
        if(anchor&&cells[anchor.role])cells[anchor.role].push(item.str);
      }
      const date=parseStatementDate((cells.date||[]).join(' '));if(!date)continue;
      output.push([date,(cells.description||[]).join(' ').trim(),(cells.debit||[]).join(' '),(cells.credit||[]).join(' '),(cells.amount||[]).join(' '),(cells.type||[]).join(' ')]);
      extracted++;
    }
  }
  if(extracted)return output;

  const fallbackRows=[['Date','Description','Debit','Credit','Amount','Type']];
  const dateRx=/(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2}|\d{1,2}[\s-][A-Za-z]{3,}[\s,-]+\d{2,4})/;
  const moneyRx=/(?:₹|INR|Rs\.?)?\s*\(?-?\d[\d,]*(?:\.\d{1,2})?\)?(?:\s*(?:DR|CR))?/gi;
  for(const line of fallbackLines){
    const dm=line.match(dateRx);if(!dm)continue;
    const date=parseStatementDate(dm[0]);if(!date)continue;
    const rest=line.slice((dm.index||0)+dm[0].length);
    const tokens=[...rest.matchAll(moneyRx)].filter(m=>/\d/.test(m[0])&&(/[,.₹]|INR|Rs\.|\bDR\b|\bCR\b/i.test(m[0])||m[0].replace(/\D/g,'').length>=3));
    if(!tokens.length)continue;
    const tail=tokens.slice(-3),amountToken=tail.length>=2?tail[tail.length-2]:tail[0];
    const amountText=amountToken[0],prefix=rest.slice(0,amountToken.index).trim(),suffix=tail.length>=2?tail[tail.length-1][0]:'';
    if(tail.length>=3){
      const debit=tail[tail.length-3][0],credit=tail[tail.length-2][0];
      fallbackRows.push([date,prefix,debit,credit,'','']);
    }else{
      const isCredit=/\b(cr|credit|deposit|refund)\b/i.test(amountText+' '+prefix);
      fallbackRows.push([date,prefix,isCredit?'':amountText,isCredit?amountText:'','','']);
    }
  }
  if(fallbackRows.length>1)return fallbackRows;
  throw Error('This PDF has no extractable statement text. It may be a scanned/image-only PDF. Please export it as Excel/CSV, or convert it to a searchable PDF before importing.');
}
async function importBank(e){
  const file=e.target.files[0];if(!file)return;
  const extension=(file.name.split('.').pop()||'').toLowerCase();
  try{
    let rows,origin='Bank Statement Import';
    if(extension==='csv'){rows=parseCSV(await file.text());origin='CSV Import'}
    else if(extension==='xlsx'||extension==='xls'){rows=await excelStatementRows(file);origin='Excel Import'}
    else if(extension==='pdf'){rows=await pdfStatementRows(file);origin='PDF Import'}
    else throw Error('Unsupported file. Please choose CSV, XLSX, XLS or PDF.');
    const list=parseStatementRows(rows,origin);
    if(!confirm('Found '+list.length+' transactions in '+file.name+'. Import them into Income / Expenses?'))return;
    for(const row of list)await saveRecord(row);
    await loadData(true);toast('Imported '+list.length+' transactions from '+extension.toUpperCase()+'.');
  }catch(err){toast(err.message||'Could not read this bank statement.');console.error(err)}
  finally{e.target.value=''}
}
function exportCsv(){const rows=[['Type','Source','Category','Date','Amount','Current Value','Notes','Payment Method']];['income','expense','savings'].forEach(t=>data[t].forEach(r=>rows.push([t,r.source,r.category,r.date,r.amount,r.currentValue,r.notes,r.paymentMethod||''])));const blob=new Blob([rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n')],{type:'text/csv'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='My-Finance-Transactions.csv';a.click();URL.revokeObjectURL(url)}
function init(){ $('clientIdInput').value=cfg.clientId||'';$('spreadsheetInput').value=cfg.spreadsheetId||'';if(cfg.spreadsheetId){$('sheetLink').href='https://docs.google.com/spreadsheets/d/'+cfg.spreadsheetId+'/edit';$('sheetLink').hidden=false} $('saveSettingsBtn').onclick=()=>{if(saveSettings())toast('Settings saved. Now tap Connect Google.')};$('connectBtn').onclick=connectGoogle;$('settingsBtn').onclick=()=>$('setupPanel').hidden=!$('setupPanel').hidden;$('refreshBtn').onclick=()=>loadData(false);$('monthFilter').type='date';data.reportDate=today();$('monthFilter').value=data.reportDate;$('monthFilter').max=today();$('monthFilter').onchange=e=>{data.reportDate=e.target.value||today();renderDashboard();renderCreditCards()};document.querySelectorAll('.tab-trigger').forEach(b=>b.onclick=()=>navigate(b.dataset.tab));['income','expense','savings'].forEach(t=>{$(t+'Form').elements.date.value=today();$(t+'Form').onsubmit=e=>submitForm(t,e)});$('expenseForm').elements.paymentMethod.value='Cash / UPI / Bank';$('creditCardForm').elements.purchaseDate.value=today();$('creditCardForm').elements.emiStartDate.value=today();const toggleEmi=()=>{$('emiFields').hidden=$('cardPaymentType').value!=='EMI'};$('cardPaymentType').onchange=toggleEmi;const updateEmi=()=>{const amount=Number($('cardPurchaseAmount').value),tenure=Number($('emiTenure').value)||1;if(amount>0&&$('monthlyEmiInput')?.dataset.manual!=='true')$('monthlyEmiInput').value=(amount/tenure).toFixed(2)};$('cardPurchaseAmount').oninput=()=>{$('monthlyEmiInput').dataset.manual='false';updateEmi()};$('emiTenure').onchange=()=>{$('monthlyEmiInput').dataset.manual='false';updateEmi()};$('monthlyEmiInput').oninput=()=>$('monthlyEmiInput').dataset.manual='true';$('creditCardForm').onsubmit=addCreditCardPurchase;$('cardBillPaymentForm').onsubmit=saveCardBillPayment;$('billSelect').onchange=e=>populateBillPaymentForm(e.target.value);$('viewCardExpensesBtn').onclick=()=>navigate('expense');$('addSelectedBtn').onclick=async()=>{const chosen=[...document.querySelectorAll('.fast-check:checked')].map(x=>data.presets.find(p=>p.id===x.dataset.i)).filter(Boolean);if(!chosen.length){toast('Select at least one quick-add item.');return}try{for(const p of chosen)await saveRecord({type:'expense',source:p.name,category:p.category,date:today(),amount:p.amount,notes:'Quick add',paymentMethod:'Cash / UPI / Bank',origin:'Fast Add'});await loadData(true);toast('Quick expenses added.')}catch(e){toast(e.message)}};$('addPresetBtn').onclick=async()=>{const name=prompt('Quick expense name:');if(!name)return;const amount=Number(prompt('Amount in INR:'));if(!(amount>0)){toast('Enter an amount above zero.');return}try{await savePreset({name,amount,category:prompt('Category:','Utilities and bills')||'Other expenses',enabled:true});await loadData(true)}catch(e){toast(e.message)}};$('bankStatementFile').onchange=importBank;$('exportBtn').onclick=exportCsv;$('reminderCloseBtn').onclick=()=>closePaymentReminder(false);$('reminderDismissBtn').onclick=()=>closePaymentReminder(true);checkPaymentReminders()}
init();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);status(cfg.clientId&&cfg.spreadsheetId?'Ready · tap Connect Google':'Setup required',false);
