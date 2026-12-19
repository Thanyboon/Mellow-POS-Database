/** MELLOW POS — Google Apps Script API (ภาษาไทย)
 * ใช้ Google Sheets เป็นฐานข้อมูล และ DriveApp เก็บรูป/สลิปที่อัปโหลด
 * ตั้งค่า: รัน setupMellowPOS() หนึ่งครั้ง แล้ว Deploy เป็น Web app
 */
const CFG = { VERSION: '1.0.0', SHEETS: ['Settings','Branches','Staff','Products','Orders','OrderItems','Payments','Logs'] };

function setupMellowPOS() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('กรุณาสร้าง Apps Script จาก Google Sheets: ส่วนขยาย > Apps Script');
  const headers = {
    Settings:['key','value'], Branches:['id','name','active'], Staff:['id','name','pin','role','branchId','active'],
    Products:['id','name','category','price','cost','stock','image','active','branchId','options'],
    Orders:['id','orderNo','branchId','channel','tableName','customer','status','paymentStatus','subtotal','discount','total','note','createdAt','createdBy'],
    OrderItems:['id','orderId','productId','name','qty','price','note','options'],
    Payments:['id','orderId','method','amount','slipUrl','status','verifiedBy','createdAt'], Logs:['id','action','detail','user','branchId','createdAt']
  };
  CFG.SHEETS.forEach(n => { let sh=ss.getSheetByName(n)||ss.insertSheet(n); if(sh.getLastRow()===0) sh.appendRow(headers[n]); });
  const set = ss.getSheetByName('Settings');
  if (set.getLastRow()===1) set.getRange(2,1,7,2).setValues([
    ['shopName','Mellow Café'],['currency','THB'],['paymentMode','manual'],['promptPayId',''],['promptPayName',''],['promptPayQR',''],['receiptFooter','ขอบคุณที่ใช้บริการ']
  ]);
  const br=ss.getSheetByName('Branches'); if(br.getLastRow()===1) br.appendRow(['BR001','สาขาหลัก',true]);
  const st=ss.getSheetByName('Staff'); if(st.getLastRow()===1) st.appendRow(['U001','เจ้าของร้าน','1234','owner','BR001',true]);
  const p=ss.getSheetByName('Products'); if(p.getLastRow()===1) p.getRange(2,1,5,10).setValues([
    ['P001','ลาเต้','กาแฟ',65,25,100,'',true,'*','[]'],['P002','อเมริกาโน่','กาแฟ',55,18,100,'',true,'*','[]'],['P003','มัทฉะลาเต้','ชา',75,30,100,'',true,'*','[]'],['P004','ข้าวกะเพราไก่','อาหาร',75,35,100,'',true,'*','[]'],['P005','เค้กช็อกโกแลต','ขนม',95,40,30,'',true,'*','[]']
  ]);
  PropertiesService.getScriptProperties().setProperty('DB_ID',ss.getId());
  return 'ตั้งค่าฐานข้อมูล Mellow POS เรียบร้อย';
}
function doGet(e){
  const q=e.parameter||{}, cb=q.callback||''; let out;
  try { const payload=q.data?JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(q.data)).getDataAsString()):{}; out=route_(q.action,payload); }
  catch(err){ out={ok:false,error:String(err.message||err)}; }
  const json=JSON.stringify(out);
  if(cb && /^[\w.$]+$/.test(cb)) return ContentService.createTextOutput(cb+'('+json+');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}
function route_(action,p){
  if(action==='bootstrap') return bootstrap_(p);
  if(action==='saveOrder') return saveOrder_(p);
  if(action==='orderStatus') return orderStatus_(p);
  if(action==='saveProduct') return saveProduct_(p);
  if(action==='deleteProduct') return deleteProduct_(p);
  if(action==='saveSettings') return saveSettings_(p);
  if(action==='addBranch') return addBranch_(p);
  if(action==='addStaff') return addStaff_(p);
  if(action==='verifyPayment') return verifyPayment_(p);
  throw new Error('ไม่พบคำสั่งที่ร้องขอ');
}
function db_(){const id=PropertiesService.getScriptProperties().getProperty('DB_ID');if(!id)throw new Error('ยังไม่ได้ตั้งค่าระบบ กรุณารัน setupMellowPOS()');return SpreadsheetApp.openById(id);}
function rows_(name){const a=db_().getSheetByName(name).getDataRange().getValues();if(a.length<2)return[];const h=a.shift();return a.filter(r=>r[0]!==''&&r[0]!=null).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]])));}
function append_(name,obj){const sh=db_().getSheetByName(name),h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];sh.appendRow(h.map(k=>obj[k]===undefined?'':obj[k]));}
function update_(name,id,obj){const sh=db_().getSheetByName(name),v=sh.getDataRange().getValues(),h=v[0],ix=h.indexOf('id');for(let r=1;r<v.length;r++)if(String(v[r][ix])===String(id)){h.forEach((k,c)=>{if(obj[k]!==undefined)sh.getRange(r+1,c+1).setValue(obj[k]);});return true;}return false;}
function settings_(){return Object.fromEntries(rows_('Settings').map(x=>[x.key,x.value]));}
function bootstrap_(p){const branch=p.branchId||'BR001';return{ok:true,version:CFG.VERSION,settings:settings_(),branches:rows_('Branches').filter(x=>x.active!==false),staff:rows_('Staff').filter(x=>x.active!==false).map(({pin,...x})=>x),products:rows_('Products').filter(x=>x.active!==false&&(x.branchId==='*'||x.branchId===branch)),orders:rows_('Orders').filter(x=>x.branchId===branch).slice(-100).reverse(),items:rows_('OrderItems'),payments:rows_('Payments')};}
function saveOrder_(p){const lock=LockService.getScriptLock();lock.waitLock(10000);try{const id='O'+Date.now(),no='A'+String(Date.now()).slice(-5),items=p.items||[];if(!items.length)throw new Error('กรุณาเลือกสินค้า');const subtotal=items.reduce((s,x)=>s+(Number(x.price)||0)*(Number(x.qty)||0),0),discount=Math.max(0,Number(p.discount)||0),total=Math.max(0,subtotal-discount);const order={id,orderNo:no,branchId:p.branchId||'BR001',channel:p.channel||'หน้าร้าน',tableName:p.tableName||'',customer:p.customer||'',status:'รอรับออเดอร์',paymentStatus:p.paymentMode==='none'?'ไม่ต้องชำระ':'รอชำระ',subtotal,discount,total,note:p.note||'',createdAt:new Date(),createdBy:p.createdBy||'พนักงาน'};append_('Orders',order);items.forEach(x=>append_('OrderItems',{id:Utilities.getUuid(),orderId:id,productId:x.productId||'',name:x.name,qty:Number(x.qty)||1,price:Number(x.price)||0,note:x.note||'',options:JSON.stringify(x.options||[])}));if(p.paymentMode==='none')append_('Payments',{id:Utilities.getUuid(),orderId:id,method:'ไม่ต้องชำระ',amount:total,slipUrl:'',status:'ยืนยันแล้ว',verifiedBy:'ระบบ',createdAt:new Date()});return{ok:true,id,orderNo:no,total};}finally{lock.releaseLock();}}
function orderStatus_(p){if(!p.id||!p.status)throw new Error('ข้อมูลสถานะไม่ครบ');update_('Orders',p.id,{status:p.status});return{ok:true};}
function saveProduct_(p){if(!p.name)throw new Error('กรุณาระบุชื่อสินค้า');const id=p.id||'P'+Utilities.getUuid().slice(0,8);const obj={id,name:p.name,category:p.category||'ทั่วไป',price:Number(p.price)||0,cost:Number(p.cost)||0,stock:Number(p.stock)||0,image:p.image||'',active:true,branchId:p.branchId||'*',options:JSON.stringify(p.options||[])};if(p.id)update_('Products',id,obj);else append_('Products',obj);return{ok:true,id};}
function deleteProduct_(p){update_('Products',p.id,{active:false});return{ok:true};}
function saveSettings_(p){const sh=db_().getSheetByName('Settings'),v=sh.getDataRange().getValues();Object.keys(p).forEach(k=>{let found=false;for(let i=1;i<v.length;i++)if(v[i][0]===k){sh.getRange(i+1,2).setValue(p[k]);found=true;break;}if(!found)sh.appendRow([k,p[k]]);});return{ok:true};}
function addBranch_(p){if(!p.name)throw new Error('กรุณาระบุชื่อสาขา');const id='BR'+Date.now().toString().slice(-6);append_('Branches',{id,name:p.name,active:true});return{ok:true,id};}
function addStaff_(p){if(!p.name||!p.pin)throw new Error('กรุณากรอกชื่อและ PIN');const id='U'+Date.now().toString().slice(-6);append_('Staff',{id,name:p.name,pin:String(p.pin),role:p.role||'cashier',branchId:p.branchId||'BR001',active:true});return{ok:true,id};}
function verifyPayment_(p){const pay=rows_('Payments').find(x=>x.orderId===p.orderId);if(pay)update_('Payments',pay.id,{status:'ยืนยันแล้ว',verifiedBy:p.verifiedBy||'ผู้จัดการ'});else append_('Payments',{id:Utilities.getUuid(),orderId:p.orderId,method:p.method||'พร้อมเพย์',amount:Number(p.amount)||0,slipUrl:p.slipUrl||'',status:'ยืนยันแล้ว',verifiedBy:p.verifiedBy||'ผู้จัดการ',createdAt:new Date()});update_('Orders',p.orderId,{paymentStatus:'ชำระแล้ว'});return{ok:true};}
