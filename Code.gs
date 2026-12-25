/** MELLOW POS — Google Apps Script API
 * รุ่น 1.1: ชุดตัวเลือกกลาง + ควบคุมสต็อกทุกสินค้า
 * อัปเกรดชีตเดิมโดยไม่ลบข้อมูล: รัน upgradeMellowPOS() หนึ่งครั้ง
 */
/** เรียกจาก Apps Script Editor หนึ่งครั้งเพื่อขอสิทธิ์ Google Drive ใหม่
 * ไม่สร้างไฟล์และไม่แก้ไขข้อมูลร้าน ใช้ตรวจว่าบัญชีผู้ Deploy เข้าถึง Drive ได้
 */
function authorizeDriveAccess() {
  const folder = DriveApp.getRootFolder();
  const folderName = folder.getName();
  return 'อนุญาต Google Drive แล้ว บัญชีนี้เข้าถึงโฟลเดอร์หลักได้: ' + folderName;
}

const CFG = {
  VERSION: '3.12.0',
  SHEETS: ['Settings','Branches','Staff','Products','Orders','OrderItems','Payments','Logs','OptionSets','CostRecipes','TableQRs','ProductCategories']
};

function setupMellowPOS() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('กรุณาสร้าง Apps Script จาก Google Sheets: ส่วนขยาย > Apps Script');
  PropertiesService.getScriptProperties().setProperty('DB_ID', ss.getId());
  upgradeMellowPOS();
  seedMellowPOS_();
  seedProductCategories_();
  return 'ตั้งค่าฐานข้อมูล Mellow POS เรียบร้อย';
}

/** อัปเกรดฐานข้อมูลเดิมอย่างปลอดภัย ไม่ลบแถวหรือชีตเดิม */
function upgradeMellowPOS() {
  let id = PropertiesService.getScriptProperties().getProperty('DB_ID');
  let ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('ไม่พบ Google Sheets ที่ผูกกับโปรเจกต์');
  PropertiesService.getScriptProperties().setProperty('DB_ID', ss.getId());

  const headers = {
    Settings:['key','value'],
    Branches:['id','name','active'],
    Staff:['id','name','pin','pinHash','pinSalt','role','branchId','active'],
    Products:['id','name','category','price','cost','stock','image','active','branchId','options','barcode'],
    Orders:['id','orderNo','branchId','channel','tableName','customer','status','paymentStatus','subtotal','discount','total','note','createdAt','createdBy','slipUrl','trackingToken','statusUpdatedAt','servedAt','updatedAt','deleted','deletedAt','deletedBy'],
    OrderItems:['id','orderId','productId','name','qty','price','note','options'],
    Payments:['id','orderId','method','amount','slipUrl','status','verifiedBy','createdAt'],
    Logs:['id','action','detail','user','branchId','createdAt'],
    OptionSets:['id','name','type','required','minSelect','maxSelect','items','active','createdAt'],
    CostRecipes:['id','branchId','name','ingredients','servings','packCost','otherCost','targetFoodCost','createdAt','updatedAt','active'],
    TableQRs:['id','branchId','tableName','active','createdAt','updatedAt'],
    ProductCategories:['id','name','active','createdAt','updatedAt']
  };

  Object.keys(headers).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(headers[name]);
    else {
      // เพิ่มเฉพาะคอลัมน์ใหม่ที่ยังไม่มี โดยคงข้อมูลเดิมทั้งหมด
      const current = sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].map(String);
      headers[name].forEach(h => {
        if (!current.includes(h)) {
          sh.getRange(1, sh.getLastColumn()+1).setValue(h);
          current.push(h);
        }
      });
    }
  });
  seedMellowPOS_();
  seedProductCategories_();
  return 'อัปเกรดฐานข้อมูลเป็น MELLOW POS 1.1 เรียบร้อย';
}

function seedMellowPOS_() {
  const ss = db_();
  const set = ss.getSheetByName('Settings');
  if (set.getLastRow() === 1) set.getRange(2,1,7,2).setValues([
    ['shopName','Mellow Café'],['currency','THB'],['paymentMode','manual'],
    ['promptPayId',''],['promptPayName',''],['promptPayQR',''],['receiptFooter','ขอบคุณที่ใช้บริการ']
  ]);
  const br = ss.getSheetByName('Branches');
  if (br.getLastRow() === 1) br.appendRow(['BR001','สาขาหลัก',true]);
  const st = ss.getSheetByName('Staff');
  if (st.getLastRow() === 1) st.appendRow(['U001','เจ้าของร้าน','1234','owner','BR001',true]);
  const p = ss.getSheetByName('Products');
  if (p.getLastRow() === 1) p.getRange(2,1,5,10).setValues([
    ['P001','ลาเต้','กาแฟ',65,25,100,'',true,'*','[]'],
    ['P002','อเมริกาโน่','กาแฟ',55,18,100,'',true,'*','[]'],
    ['P003','มัทฉะลาเต้','ชา',75,30,100,'',true,'*','[]'],
    ['P004','ข้าวกะเพราไก่','อาหาร',75,35,100,'',true,'*','[]'],
    ['P005','เค้กช็อกโกแลต','ขนม',95,40,30,'',true,'*','[]']
  ]);
}

function seedProductCategories_() {
  const sh=db_().getSheetByName('ProductCategories');
  if(!sh) return;
  const existing=new Set(rows_('ProductCategories').map(x=>String(x.name||'').trim().toLowerCase()));
  const fromProducts=[...new Set(rows_('Products').map(x=>String(x.category||'').trim()).filter(Boolean))];
  const defaults=['กาแฟ','ชา','อาหาร','ขนม'];
  [...fromProducts,...defaults].forEach(name=>{
    const key=name.toLowerCase();
    if(!existing.has(key)) { append_('ProductCategories',{id:'CAT'+Utilities.getUuid().slice(0,8),name,active:true,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}); existing.add(key); }
  });
}

function doPost(e) {
  let body={};
  try {
    body=JSON.parse((e.postData&&e.postData.contents)||'{}');
    if(body.action==='imageUploadDirect') {
      const uploadPayload=body.payload||{};
      const session=authSession_(uploadPayload.sessionToken);
      if(!['owner','manager'].includes(String(session.role))) throw new Error('ไม่มีสิทธิ์อัปโหลดรูป');
      const result=saveImageDirect_(uploadPayload);
      CacheService.getScriptCache().put('mellow_image_status_'+String(body.payload.uploadId),JSON.stringify(result),21600);
      return ContentService.createTextOutput(JSON.stringify({ok:true})).setMimeType(ContentService.MimeType.JSON);
    }
    throw new Error('ไม่พบคำสั่ง POST');
  } catch(err) {
    const id=body&&body.payload&&body.payload.uploadId;
    if(id) CacheService.getScriptCache().put('mellow_image_status_'+String(id),JSON.stringify({ok:false,error:String(err.message||err)}),21600);
    return ContentService.createTextOutput(JSON.stringify({ok:false,error:String(err.message||err)})).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet(e) {
  const q = e.parameter || {}, cb = q.callback || '';
  let out;
  try {
    const payload = q.data ? JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(q.data)).getDataAsString()) : {};
    out = route_(q.action, payload);
  } catch(err) { out = {ok:false,error:String(err.message || err)}; }
  const json = JSON.stringify(out);
  if (cb && /^[\w.$]+$/.test(cb))
    return ContentService.createTextOutput(cb+'('+json+');').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function route_(action,p) {
  if (action==='login') return login_(p);
  if (action==='logout') { const t=String(p.sessionToken||''); if(t) CacheService.getScriptCache().remove('mellow_session_'+t); return {ok:true}; }
  // Public customer flows are deliberately limited to menu browsing, order placement,
  // slip submission and token-based order tracking. All management APIs require a session.
  // saveOrder is public only for customer QR ordering without a staff session.
  // POS orders must authenticate so hold=true is honored and staff permissions apply.
  const publicActions=['submitPaymentSlip','trackOrder','displayGet'];
  const publicCustomerOrder=action==='saveOrder'&&!p.sessionToken;
  let session=null;
  if (!(action==='bootstrap' && p.public===true) && !publicActions.includes(action) && !publicCustomerOrder) {
    session=authSession_(p.sessionToken);
    authorizeAction_(action,session,p);
  }
  if (action==='changePin') return changePin_(p,session);
  if (action==='bootstrap') {
    if (p.public===true) return bootstrap_({branchId:p.branchId||'BR001',public:true});
    const requested=session.role==='owner'?(p.branchId||session.branchId):session.branchId;
    return bootstrap_({branchId:requested});
  }
  if (action==='saveCostRecipe') return saveCostRecipe_(p);
  if (action==='deleteCostRecipe') return deleteCostRecipe_(p);
  if (action==='saveTableQRs') return saveTableQRs_(p);
  if (action==='deleteTableQR') return deleteTableQR_(p);
  if (action==='renameTableQR') return renameTableQR_(p);
  if (action==='saveOrder') { if(p.hold===true&&!session) throw new Error('การพักบิลต้องเข้าสู่ระบบพนักงาน กรุณาเข้าสู่ระบบใหม่'); return saveOrder_(p); }
  if (action==='displayUpdate') return displayUpdate_(p,session);
  if (action==='displayGet') return displayGet_(p);
  if (action==='cancelOrder') return cancelOrder_(p);
  if (action==='deleteOrder') return deleteOrder_(p,session);
  if (action==='updateOrderItems') return updateOrderItems_(p);
  if (action==='moveOrderTable') return moveOrderTable_(p);
  if (action==='orderStatus') return orderStatus_(p);
  if (action==='trackOrder') return trackOrder_(p);
  if (action==='saveProduct') return saveProduct_(p);
  if (action==='saveCategory') return saveCategory_(p);
  if (action==='deleteCategory') return deleteCategory_(p);
  if (action==='deleteProduct') return deleteProduct_(p);
  if (action==='saveSettings') return saveSettings_(p);
  if (action==='addBranch') return addBranch_(p);
  if (action==='addStaff') return addStaff_(p);
  if (action==='verifyPayment') return verifyPayment_(p);
  if (action==='submitPaymentSlip') return submitPaymentSlip_(p);
  if (action==='saveOptionSet') return saveOptionSet_(p);
  if (action==='deleteOptionSet') return deleteOptionSet_(p);
  if (action==='imageUploadStatus') return imageUploadStatus_(p);
  if (action==='imageUploadStart') return imageUploadStart_(p);
  if (action==='imageUploadChunk') return imageUploadChunk_(p);
  if (action==='imageUploadFinish') return imageUploadFinish_(p);
  throw new Error('ไม่พบคำสั่งที่ร้องขอ');
}

function pinHash_(pin,salt) {
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(salt)+'|'+String(pin),Utilities.Charset.UTF_8);
  return bytes.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
}
function changePin_(p,s) {
  const oldPin=String(p.oldPin||'').trim(), newPin=String(p.newPin||'').trim();
  if(!/^\d{4,6}$/.test(newPin)) throw new Error('PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก');
  const staff=rows_('Staff').find(x=>String(x.id)===String(s.staffId)&&x.active!==false);
  if(!staff) throw new Error('ไม่พบบัญชีพนักงาน');
  const valid=staff.pinHash&&staff.pinSalt ? pinHash_(oldPin,staff.pinSalt)===String(staff.pinHash) : String(staff.pin||'')===oldPin;
  if(!valid) throw new Error('PIN ปัจจุบันไม่ถูกต้อง');
  const salt=Utilities.getUuid()+Utilities.getUuid();
  update_('Staff',staff.id,{pin:'',pinSalt:salt,pinHash:pinHash_(newPin,salt)});
  return {ok:true,message:'เปลี่ยน PIN เรียบร้อยแล้ว'};
}

/** ใช้กรณีลืม PIN เจ้าของร้าน: เปิด Apps Script ด้วยบัญชีเจ้าของฐานข้อมูล แล้วรัน resetOwnerPin('PINใหม่') */
function resetOwnerPin(newPin) {
  newPin=String(newPin||'').trim();
  if(!/^\d{4,6}$/.test(newPin)) throw new Error('PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก');
  const staff=rows_('Staff').find(x=>String(x.role)==='owner'&&x.active!==false);
  if(!staff) throw new Error('ไม่พบบัญชีเจ้าของร้านที่เปิดใช้งาน');
  const salt=Utilities.getUuid()+Utilities.getUuid();
  update_('Staff',staff.id,{pin:'',pinSalt:salt,pinHash:pinHash_(newPin,salt)});
  return 'ตั้ง PIN เจ้าของร้านใหม่เรียบร้อยแล้ว สามารถกลับไปเข้าสู่ระบบได้';
}

/**
 * กู้คืน PIN พนักงานทุกบัญชีที่เปิดใช้งาน
 * วิธีใช้: Run resetAllStaffPinsOnce() แล้วดูผลลัพธ์ใน Execution log
 * ระบบสร้าง PIN ชั่วคราวแยกคนละชุด ไม่ใช้ PIN เดียวกันทั้งร้าน
 * หลังจด PIN ให้ลบฟังก์ชันนี้ออกจากโปรเจกต์ทันที
 */
function resetAllStaffPinsOnce() {
  const active=rows_('Staff').filter(x=>x.active!==false);
  if(!active.length) throw new Error('ไม่พบบัญชีพนักงานที่เปิดใช้งาน');
  const results=[];
  active.forEach(staff=>{
    const pin=String(Math.floor(100000+Math.random()*900000));
    const salt=Utilities.getUuid()+Utilities.getUuid();
    update_('Staff',staff.id,{pin:'',pinSalt:salt,pinHash:pinHash_(pin,salt)});
    results.push({name:String(staff.name||''),role:String(staff.role||'cashier'),branchId:String(staff.branchId||'BR001'),temporaryPIN:pin});
  });
  return JSON.stringify({message:'ตั้ง PIN ชั่วคราวใหม่แล้ว ให้ส่ง PIN ให้เจ้าของบัญชีแต่ละคนเป็นการส่วนตัว',accounts:results},null,2);
}

function login_(p) {
  const pin=String(p.pin||'').trim();
  if(!/^\d{4,6}$/.test(pin)) throw new Error('กรุณากรอก PIN 4–6 หลัก');
  const cache=CacheService.getScriptCache(), ipKey='mellow_login_attempts';
  const attempts=Number(cache.get(ipKey)||0);
  if(attempts>=8) throw new Error('ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 10 นาที');
  const staffList=rows_('Staff').filter(x=>x.active!==false);
  let staff=staffList.find(x=>x.pinHash && x.pinSalt && pinHash_(pin,x.pinSalt)===String(x.pinHash));
  // Migrate legacy plaintext PIN to salted SHA-256 on first successful login.
  if(!staff) {
    const legacy=staffList.find(x=>String(x.pin||'')===pin);
    if(legacy) {
      const salt=Utilities.getUuid()+Utilities.getUuid();
      update_('Staff',legacy.id,{pin:'',pinSalt:salt,pinHash:pinHash_(pin,salt)});
      staff={...legacy,pin:'',pinSalt:salt,pinHash:pinHash_(pin,salt)};
    }
  }
  if(!staff) { cache.put(ipKey,String(attempts+1),600); throw new Error('PIN ไม่ถูกต้อง'); }
  cache.remove(ipKey);
  const token=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
  const session={staffId:String(staff.id),name:String(staff.name),role:String(staff.role||'cashier'),branchId:String(staff.branchId||'BR001'),createdAt:Date.now()};
  cache.put('mellow_session_'+token,JSON.stringify(session),21600);
  return {ok:true,token,user:{id:session.staffId,name:session.name,role:session.role,branchId:session.branchId}};
}
function authSession_(token) {
  token=String(token||'');
  if(token.length<40) throw new Error('กรุณาเข้าสู่ระบบใหม่');
  const raw=CacheService.getScriptCache().get('mellow_session_'+token);
  if(!raw) throw new Error('หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่');
  const s=JSON.parse(raw);
  const staff=rows_('Staff').find(x=>String(x.id)===s.staffId&&x.active!==false);
  if(!staff) throw new Error('บัญชีพนักงานถูกปิดใช้งาน');
  return s;
}
function authorizeAction_(action,s,p) {
  const ownerOnly=['saveSettings','addBranch','addStaff'];
  const managerActions=['deleteOrder','moveOrderTable','saveProduct','deleteProduct','saveCategory','deleteCategory','saveOptionSet','deleteOptionSet','saveCostRecipe','deleteCostRecipe','saveTableQRs','deleteTableQR','renameTableQR','verifyPayment'];
  const staffActions=['bootstrap','saveOrder','orderStatus','displayUpdate','cancelOrder','updateOrderItems','imageUploadStatus','imageUploadStart','imageUploadChunk','imageUploadFinish','submitPaymentSlip'];
  if(ownerOnly.includes(action) && s.role!=='owner') throw new Error('เฉพาะเจ้าของร้านเท่านั้นที่ทำรายการนี้ได้');
  if(managerActions.includes(action) && !['owner','manager'].includes(s.role)) throw new Error('ไม่มีสิทธิ์จัดการข้อมูลนี้');
  if(staffActions.includes(action) && !['owner','manager','cashier','kitchen'].includes(s.role)) throw new Error('ไม่มีสิทธิ์ทำรายการนี้');
  if(s.role!=='owner' && p.branchId && String(p.branchId)!==String(s.branchId)) throw new Error('ไม่มีสิทธิ์เข้าถึงสาขานี้');
  if(s.role!=='owner' && p.branchId===undefined) p.branchId=s.branchId;
}

function db_() {
  const id = PropertiesService.getScriptProperties().getProperty('DB_ID');
  if (!id) throw new Error('ยังไม่ได้ตั้งค่าระบบ กรุณารัน setupMellowPOS() หรือ upgradeMellowPOS()');
  return SpreadsheetApp.openById(id);
}
function rows_(name) {
  const sh=db_().getSheetByName(name);
  if (!sh || sh.getLastRow()<2) return [];
  const a=sh.getDataRange().getValues(), h=a.shift();
  return a.filter(r=>r[0]!=='' && r[0]!=null).map(r=>Object.fromEntries(h.map((k,i)=>[k,r[i]])));
}
function append_(name,obj) {
  const sh=db_().getSheetByName(name), h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  sh.appendRow(h.map(k=>obj[k]===undefined?'':obj[k]));
}
function update_(name,id,obj) {
  const sh=db_().getSheetByName(name);
  if(!sh || sh.getLastRow()<2) return false;
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  const idCol=headers.indexOf('id');
  if(idCol<0) return false;
  // Search only the ID column; avoid loading every cell in a large sheet for one edit.
  const hit=sh.getRange(2,idCol+1,sh.getLastRow()-1,1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  if(!hit) return false;
  const rowNo=hit.getRow();
  const row=sh.getRange(rowNo,1,1,headers.length).getValues()[0];
  headers.forEach((key,c)=>{if(Object.prototype.hasOwnProperty.call(obj,key)) row[c]=obj[key];});
  sh.getRange(rowNo,1,1,headers.length).setValues([row]);
  return true;
}
function settings_(){return Object.fromEntries(rows_('Settings').map(x=>[x.key,x.value]));}

function bootstrap_(p) {
  const branch=p.branchId||'BR001';
  const settings=settings_();
  const products=rows_('Products').filter(x=>x.active!==false&&(x.branchId==='*'||x.branchId===branch));
  // Public customer menu needs only settings, products and categories. Avoid reading
  // order history, kitchen data, costing recipes and QR tables on every menu open.
  if(p.public===true) return {
    ok:true,version:CFG.VERSION,settings,
    products:products.map(({id,name,category,price,stock,image,options})=>({id,name,category,price,stock,image,options})),
    categories:rows_('ProductCategories').filter(x=>x.active!==false).map(({id,name})=>({id,name}))
  };
  return {
    ok:true,version:CFG.VERSION,settings,
    branches:rows_('Branches').filter(x=>x.active!==false && String(x.id)===String(branch)),
    staff:rows_('Staff').filter(x=>x.active!==false).map(({pin,pinHash,pinSalt,...x})=>x),
    products,
    categories:rows_('ProductCategories').filter(x=>x.active!==false).sort((a,b)=>String(a.name).localeCompare(String(b.name),'th')),
    // อ่านเฉพาะ 100 ออเดอร์ล่าสุด ไม่ดึงประวัติรายการสินค้า/การชำระทั้งหมดทุกครั้ง
    orders:lastRows_('Orders',150).filter(x=>x.branchId===branch && x.deleted!==true && String(x.deleted)!=='TRUE').slice(-100).reverse(),
    orderItems:rows_('OrderItems').filter(x=>x.voided!==true && lastRows_('Orders',100).some(o=>String(o.branchId)===String(branch)&&String(o.id)===String(x.orderId))).map(x=>({...x,options:parseJson_(x.options,[])})),
    optionSets:rows_('OptionSets').filter(x=>x.active!==false).map(x=>({...x,items:parseJson_(x.items,[])})),
    costRecipes:rows_('CostRecipes').filter(x=>x.active!==false && (x.branchId==='*'||x.branchId===branch)).map(x=>({...x,ingredients:parseJson_(x.ingredients,[])})),
    tableQRs:rows_('TableQRs').filter(x=>x.active!==false && String(x.branchId)===String(branch)).sort((a,b)=>String(a.tableName).localeCompare(String(b.tableName),'th',{numeric:true}))
  };
}
function lastRows_(name,limit) {
  const sh=db_().getSheetByName(name);
  if(!sh||sh.getLastRow()<2)return [];
  const last=sh.getLastRow(), start=Math.max(2,last-limit+1);
  const values=sh.getRange(start,1,last-start+1,sh.getLastColumn()).getValues();
  const headers=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];
  return values.filter(r=>r[0]!==''&&r[0]!=null).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]])));
}
function parseJson_(s, fallback) { try { return typeof s==='string' ? JSON.parse(s||'null')||fallback : s||fallback; } catch(e) { return fallback; } }

function saveProduct_(p) {
  if(!String(p.name||'').trim()) throw new Error('กรุณาระบุชื่อสินค้า');
  const price=Number(p.price), cost=Number(p.cost), stock=Number(p.stock);
  if(!Number.isFinite(price)||price<0) throw new Error('ราคาขายไม่ถูกต้อง');
  if(!Number.isFinite(cost)||cost<0) throw new Error('ต้นทุนไม่ถูกต้อง');
  if(!Number.isInteger(stock)||stock<0) throw new Error('สต็อกต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
  const optionSetIds=(p.optionSetIds||[]).map(String);
  const valid=new Set(rows_('OptionSets').filter(x=>x.active!==false).map(x=>String(x.id)));
  optionSetIds.forEach(id=>{if(!valid.has(id)) throw new Error('พบชุดตัวเลือกที่ไม่มีอยู่ กรุณาโหลดหน้าใหม่');});
  const id=p.id||'P'+Utilities.getUuid().slice(0,8);
  const obj={id,name:String(p.name).trim(),category:String(p.category||'ทั่วไป').trim(),price,cost,stock,
    image:p.image||'',active:true,branchId:p.branchId||'*',options:JSON.stringify(optionSetIds),barcode:String(p.barcode||'').trim()};
  if(p.id) { if(!update_('Products',id,obj)) throw new Error('ไม่พบสินค้าเดิม'); }
  else append_('Products',obj);
  return {ok:true,id};
}
function saveCategory_(p) {
  const name=String(p.name||'').trim();
  if(!name) throw new Error('กรุณาระบุชื่อหมวดหมู่');
  const all=rows_('ProductCategories');
  const duplicate=all.find(x=>x.active!==false&&String(x.name).toLowerCase()===name.toLowerCase()&&String(x.id)!==String(p.id||''));
  if(duplicate) throw new Error('มีหมวดหมู่นี้อยู่แล้ว');
  const now=new Date().toISOString();
  if(p.id) {
    const old=all.find(x=>String(x.id)===String(p.id));
    if(!old) throw new Error('ไม่พบหมวดหมู่');
    update_('ProductCategories',p.id,{name,updatedAt:now});
    // Keep existing products linked to the renamed category.
    rows_('Products').filter(x=>String(x.category)===String(old.name)).forEach(x=>update_('Products',x.id,{category:name}));
    return {ok:true,id:p.id,name};
  }
  const id='CAT'+Utilities.getUuid().slice(0,8);
  append_('ProductCategories',{id,name,active:true,createdAt:now,updatedAt:now});
  return {ok:true,id,name};
}
function deleteCategory_(p) {
  const cat=rows_('ProductCategories').find(x=>String(x.id)===String(p.id));
  if(!cat) throw new Error('ไม่พบหมวดหมู่');
  const inUse=rows_('Products').some(x=>x.active!==false&&String(x.category)===String(cat.name));
  if(inUse) throw new Error('หมวดหมู่นี้ยังมีสินค้าใช้อยู่ กรุณาย้ายสินค้าก่อนลบ');
  update_('ProductCategories',p.id,{active:false,updatedAt:new Date().toISOString()});
  return {ok:true};
}

function deleteProduct_(p){update_('Products',p.id,{active:false});return{ok:true};}

function saveOptionSet_(p) {
  const name=String(p.name||'').trim();
  if(!name) throw new Error('กรุณาตั้งชื่อชุดตัวเลือก');
  const items=(p.items||[]).map(x=>({name:String(x.name||'').trim(),price:Number(x.price)||0}))
    .filter(x=>x.name);
  if(items.length<1) throw new Error('เพิ่มตัวเลือกอย่างน้อย 1 รายการ');
  if(items.some(x=>x.price<0||!Number.isFinite(x.price))) throw new Error('ราคาตัวเลือกไม่ถูกต้อง');
  const type=p.type==='multiple'?'multiple':'single';
  const min=Math.max(0,Number(p.minSelect)||0), max=Math.max(1,Number(p.maxSelect)||1);
  if(min>max || max>items.length) throw new Error('จำนวนขั้นต่ำ/สูงสุดไม่ถูกต้อง');
  const id=p.id||'OS'+Utilities.getUuid().slice(0,8);
  const obj={id,name,type,required:!!p.required,minSelect:min,maxSelect:type==='single'?1:max,
    items:JSON.stringify(items),active:true,createdAt:new Date()};
  if(p.id) { if(!update_('OptionSets',id,obj)) throw new Error('ไม่พบชุดตัวเลือกเดิม'); }
  else append_('OptionSets',obj);
  return {ok:true,id};
}
function deleteOptionSet_(p) {
  const id=String(p.id||'');
  const used=rows_('Products').some(x=>parseJson_(x.options,[]).includes(id));
  if(used) throw new Error('ชุดตัวเลือกนี้ถูกใช้งานกับสินค้าอยู่ กรุณาถอดออกจากสินค้าก่อนลบ');
  update_('OptionSets',id,{active:false});
  return {ok:true};
}

function saveOrder_(p) {
  const lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const branchId=String(p.branchId||'BR001');
    const branch=rows_('Branches').find(b=>String(b.id)===branchId&&b.active!==false);
    if(!branch) throw new Error('ไม่พบสาขาที่เลือก');
    const input=p.items||[];
    if(!input.length) throw new Error('กรุณาเลือกสินค้า');
    const products=rows_('Products');
    const optionSets=rows_('OptionSets').filter(x=>x.active!==false).map(x=>({...x,items:parseJson_(x.items,[])}));
    const needed={}, normalized=[];
    input.forEach(x=>{
      const product=products.find(z=>String(z.id)===String(x.productId)&&z.active!==false&&(z.branchId==='*'||String(z.branchId)===branchId));
      if(!product) throw new Error('ไม่พบสินค้าบางรายการในสาขานี้');
      const qty=Number(x.qty);
      if(!Number.isInteger(qty)||qty<1||qty>99) throw new Error('จำนวนสินค้าไม่ถูกต้อง');
      needed[product.id]=(needed[product.id]||0)+qty;
      const allowed=parseJson_(product.options,[]).map(String);
      const selected=Array.isArray(x.options)?x.options:[];
      let extra=0;
      selected.forEach(choice=>{
        const set=optionSets.find(s=>String(s.id)===String(choice.setId)&&allowed.includes(String(s.id)));
        if(!set) throw new Error('พบตัวเลือกสินค้าที่ไม่ถูกต้อง');
        const item=(set.items||[]).find(it=>String(it.name)===String(choice.name));
        if(!item) throw new Error('ไม่พบตัวเลือก '+String(choice.name||''));
        extra+=Number(item.price)||0;
      });
      const base=Number(product.price)||0;
      normalized.push({productId:product.id,name:product.name,qty,price:base+extra,note:String(x.note||''),options:selected});
    });
    Object.keys(needed).forEach(id=>{
      const product=products.find(x=>String(x.id)===String(id));
      if(Number(product.stock)<needed[id]) throw new Error('สต็อกสินค้า "'+product.name+'" ไม่เพียงพอ (เหลือ '+product.stock+')');
    });
    const settings=settings_(), paymentMode=settings.paymentMode||'manual';
    const id='O'+Date.now()+Utilities.getUuid().slice(0,4);
    const no='A'+String(Date.now()).slice(-5);
    const subtotal=normalized.reduce((s,x)=>s+x.price*x.qty,0);
    const discount=Math.min(subtotal,Math.max(0,Number(p.discount)||0)), total=Math.max(0,subtotal-discount);
    const order={id,orderNo:no,branchId,channel:p.channel||'หน้าร้าน',
      tableName:String(p.tableName||'').slice(0,80),customer:String(p.customer||'').slice(0,100),
      status:(p.hold===true?'พักบิล':'รอรับออเดอร์'),paymentStatus:paymentMode==='none'?'ไม่ต้องชำระ':'รอชำระ',trackingToken:Utilities.getUuid().replace(/-/g,''),statusUpdatedAt:new Date(),
      subtotal,discount,total,note:String(p.note||'').slice(0,500),
      createdAt:new Date(),createdBy:String(p.createdBy||'ลูกค้าสแกน QR').slice(0,80),servedAt:'',updatedAt:new Date()};
    append_('Orders',order);
    normalized.forEach(x=>{
      append_('OrderItems',{id:Utilities.getUuid(),orderId:id,productId:x.productId,name:x.name,
        qty:x.qty,price:x.price,note:x.note,options:JSON.stringify(x.options||[])});
    });
    // หักสต็อกครั้งเดียวต่อสินค้า ป้องกันกรณีลูกค้าเพิ่มสินค้าเดียวกันหลายบรรทัด
    Object.keys(needed).forEach(productId=>{
      const prod=products.find(z=>String(z.id)===String(productId));
      if(prod) update_('Products',prod.id,{stock:Number(prod.stock)-needed[productId]});
    });
    if(paymentMode==='none') append_('Payments',{id:Utilities.getUuid(),orderId:id,method:'ไม่ต้องชำระ',
      amount:total,slipUrl:'',status:'ยืนยันแล้ว',verifiedBy:'ระบบ',createdAt:new Date()});
    return{ok:true,id,orderNo:no,total,paymentMode,trackingToken:order.trackingToken};
  } finally { lock.releaseLock(); }
}
function orderStatus_(p){
  const allowed=['พักบิล','รอรับออเดอร์','กำลังทำ','เสร็จแล้ว','ส่งมอบ','ยกเลิก'];
  if(!p.id||!allowed.includes(String(p.status)))throw new Error('ข้อมูลสถานะไม่ถูกต้อง');
  const order=rows_('Orders').find(x=>String(x.id)===String(p.id));if(!order)throw new Error('ไม่พบออเดอร์');
  if(p.branchId&&String(order.branchId)!==String(p.branchId))throw new Error('ไม่มีสิทธิ์เข้าถึงออเดอร์สาขานี้');
  const current=['พักบิล','รอรับออเดอร์','กำลังทำ','เสร็จแล้ว','ส่งมอบ','ยกเลิก'];
  const from=current.indexOf(String(order.status)),to=current.indexOf(String(p.status));
  if(p.status!=='ยกเลิก' && to<from)throw new Error('ไม่สามารถย้อนสถานะออเดอร์ได้');
  const patch={status:p.status,statusUpdatedAt:new Date(),updatedAt:new Date()};
  if(p.status==='ส่งมอบ') patch.servedAt=new Date();
  update_('Orders',p.id,patch);return{ok:true,status:p.status};
}

function displayUpdate_(p,session){
  const key=String(p.displayKey||'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,80);
  if(key.length<12) throw new Error('รหัสจอลูกค้าไม่ถูกต้อง');
  if(String(session.branchId)!==String(p.branchId) && session.role!=='owner') throw new Error('ไม่มีสิทธิ์สาขานี้');
  const payload={shopName:String(p.shopName||'MELLOW POS'),items:Array.isArray(p.items)?p.items.slice(0,80):[],
    total:Number(p.total)||0,qr:String(p.qr||''),branchId:String(p.branchId||session.branchId),
    updatedAt:Date.now(),orderNo:String(p.orderNo||'')};
  CacheService.getScriptCache().put('mellow_display_'+key,JSON.stringify(payload),21600);
  return {ok:true,updatedAt:payload.updatedAt};
}
function displayGet_(p){
  const key=String(p.displayKey||'').replace(/[^A-Za-z0-9_-]/g,'').slice(0,80);
  if(key.length<12) throw new Error('ไม่พบรหัสจอลูกค้า');
  const raw=CacheService.getScriptCache().get('mellow_display_'+key);
  return {ok:true,display:raw?JSON.parse(raw):null};
}

function updateOrderItems_(p){
 const lock=LockService.getScriptLock();lock.waitLock(10000);
 try{
  const id=String(p.id||''),o=rows_('Orders').find(x=>String(x.id)===id);
  if(!o)throw new Error('ไม่พบออเดอร์');
  if(p.branchId&&String(o.branchId)!==String(p.branchId))throw new Error('ไม่มีสิทธิ์เข้าถึงออเดอร์สาขานี้');
  if(['ยกเลิก','ส่งมอบ'].includes(String(o.status)))throw new Error('ออเดอร์นี้ปิดแล้ว ไม่สามารถแก้ไขได้');
  if(o.paymentStatus==='ชำระแล้ว')throw new Error('ออเดอร์ที่ชำระแล้วไม่สามารถแก้ไขได้');
  const input=Array.isArray(p.items)?p.items:[];if(!input.length)throw new Error('ออเดอร์ต้องมีสินค้าอย่างน้อย 1 รายการ');
  const products=rows_('Products'),sets=rows_('OptionSets').filter(x=>x.active!==false).map(x=>({...x,items:parseJson_(x.items,[])}));
  const old=rows_('OrderItems').filter(x=>String(x.orderId)===id&&x.voided!==true);
  const oldQty={};old.forEach(x=>oldQty[x.productId]=(oldQty[x.productId]||0)+Number(x.qty||0));
  const normalized=[],newQty={};
  input.forEach(x=>{
   const pr=products.find(z=>String(z.id)===String(x.productId)&&z.active!==false&&(z.branchId==='*'||String(z.branchId)===String(o.branchId)));
   if(!pr)throw new Error('ไม่พบสินค้าในสาขานี้');
   const qty=Number(x.qty);if(!Number.isInteger(qty)||qty<1||qty>99)throw new Error('จำนวนสินค้าไม่ถูกต้อง');
   let extra=0;const allowed=parseJson_(pr.options,[]).map(String);
   (Array.isArray(x.options)?x.options:[]).forEach(ch=>{
    const set=sets.find(s=>String(s.id)===String(ch.setId)&&allowed.includes(String(s.id)));
    const item=set&&(set.items||[]).find(it=>String(it.name)===String(ch.name));
    if(!item)throw new Error('ตัวเลือกสินค้าไม่ถูกต้อง');extra+=Number(item.price)||0;
   });
   normalized.push({productId:pr.id,name:pr.name,qty,price:Number(pr.price)+extra,note:String(x.note||''),options:x.options||[]});
   newQty[pr.id]=(newQty[pr.id]||0)+qty;
  });
  const ids=new Set([...Object.keys(oldQty),...Object.keys(newQty)]);
  ids.forEach(pid=>{
   const pr=products.find(x=>String(x.id)===String(pid));if(!pr)return;
   const delta=(newQty[pid]||0)-(oldQty[pid]||0);
   if(delta>0&&Number(pr.stock)<delta)throw new Error('สต็อกสินค้า "'+pr.name+'" ไม่เพียงพอ');
   update_('Products',pid,{stock:Number(pr.stock)-delta});
  });
  old.forEach(x=>update_('OrderItems',x.id,{voided:true}));
  normalized.forEach(x=>append_('OrderItems',{id:Utilities.getUuid(),orderId:id,productId:x.productId,name:x.name,qty:x.qty,price:x.price,note:x.note,options:JSON.stringify(x.options),voided:false}));
  const subtotal=normalized.reduce((sum,x)=>sum+x.qty*x.price,0),discount=Math.min(subtotal,Number(o.discount)||0);
  update_('Orders',id,{subtotal,discount,total:subtotal-discount,updatedAt:new Date(),statusUpdatedAt:new Date()});
  return {ok:true,total:subtotal-discount};
 } finally {lock.releaseLock();}
}

function cancelOrder_(p){
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    const id=String(p.id||''),o=rows_('Orders').find(x=>String(x.id)===id);
    if(!o) throw new Error('ไม่พบออเดอร์');
    if(p.branchId&&String(o.branchId)!==String(p.branchId))throw new Error('ไม่มีสิทธิ์เข้าถึงออเดอร์สาขานี้');
    if(o.status==='ยกเลิก') return {ok:true,alreadyCancelled:true};
    if(o.paymentStatus==='ชำระแล้ว') throw new Error('ออเดอร์ที่ชำระแล้วต้องทำรายการคืนเงินแยกก่อนยกเลิก');
    const lines=rows_('OrderItems').filter(x=>String(x.orderId)===id&&x.voided!==true);
    const products=rows_('Products');
    const qty={};lines.forEach(x=>{qty[x.productId]=(qty[x.productId]||0)+Number(x.qty||0);});
    Object.keys(qty).forEach(pid=>{const pr=products.find(x=>String(x.id)===String(pid));if(pr)update_('Products',pid,{stock:Number(pr.stock||0)+qty[pid]});});
    update_('Orders',id,{status:'ยกเลิก',cancelReason:String(p.reason||'ยกเลิกโดยพนักงาน').slice(0,200),statusUpdatedAt:new Date(),updatedAt:new Date()});
    return {ok:true};
  } finally {lock.releaseLock();}
}
/** Soft-delete an unpaid order from normal views; preserve audit history in Sheets. */
function deleteOrder_(p,session){
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    const id=String(p.id||''),o=rows_('Orders').find(x=>String(x.id)===id);
    if(!o)throw new Error('ไม่พบออเดอร์');
    if(p.branchId&&String(o.branchId)!==String(p.branchId))throw new Error('ไม่มีสิทธิ์เข้าถึงออเดอร์สาขานี้');
    if(o.paymentStatus==='ชำระแล้ว')throw new Error('ออเดอร์ที่ชำระแล้วไม่สามารถลบได้ กรุณาทำรายการคืนเงินก่อน');
    if(o.deleted===true||String(o.deleted)==='TRUE')return {ok:true,alreadyDeleted:true};
    if(o.status!=='ยกเลิก'){
      const lines=rows_('OrderItems').filter(x=>String(x.orderId)===id&&x.voided!==true&&String(x.voided)!=='TRUE');
      const products=rows_('Products'),qty={};
      lines.forEach(x=>{qty[x.productId]=(qty[x.productId]||0)+Number(x.qty||0);});
      Object.keys(qty).forEach(pid=>{const pr=products.find(x=>String(x.id)===String(pid));if(pr)update_('Products',pid,{stock:Number(pr.stock||0)+qty[pid]});});
    }
    update_('Orders',id,{status:'ยกเลิก',deleted:true,deletedAt:new Date(),deletedBy:String(session?.name||'ผู้จัดการ'),cancelReason:'ลบรายการโดยผู้จัดการ',statusUpdatedAt:new Date(),updatedAt:new Date()});
    return {ok:true};
  } finally {lock.releaseLock();}
}

function moveOrderTable_(p){
  const id=String(p.id||''),table=String(p.tableName||'').trim();
  if(!table) throw new Error('กรุณาระบุโต๊ะปลายทาง');
  const o=rows_('Orders').find(x=>String(x.id)===id);
  if(!o) throw new Error('ไม่พบออเดอร์');
  if(p.branchId&&String(o.branchId)!==String(p.branchId))throw new Error('ไม่มีสิทธิ์เข้าถึงออเดอร์สาขานี้');
  if(o.status==='ส่งมอบ'||o.status==='ยกเลิก') throw new Error('ไม่สามารถย้ายโต๊ะของออเดอร์ที่ปิดแล้ว');
  update_('Orders',id,{tableName:table,updatedAt:new Date()});
  return {ok:true,tableName:table};
}

function trackOrder_(p){
  const token=String(p.token||'');if(token.length<20)throw new Error('รหัสติดตามไม่ถูกต้อง');
  const o=rows_('Orders').find(x=>String(x.trackingToken||'')===token);if(!o)throw new Error('ไม่พบออเดอร์');
  return{ok:true,order:{orderNo:o.orderNo,status:o.status,paymentStatus:o.paymentStatus,tableName:o.tableName,total:o.total,createdAt:o.createdAt,statusUpdatedAt:o.statusUpdatedAt}};
}
function saveSettings_(p) {
  const sh=db_().getSheetByName('Settings'), v=sh.getDataRange().getValues();
  const index=new Map();
  for(let i=1;i<v.length;i++) index.set(String(v[i][0]),i);
  const append=[];
  Object.keys(p).forEach(k=>{
    if(index.has(k)) v[index.get(k)][1]=p[k];
    else append.push([k,p[k]]);
  });
  if(v.length>1) sh.getRange(2,1,v.length-1,Math.max(2,sh.getLastColumn())).setValues(v.slice(1).map(r=>{const row=r.slice();while(row.length<Math.max(2,sh.getLastColumn()))row.push('');return row;}));
  if(append.length) sh.getRange(sh.getLastRow()+1,1,append.length,2).setValues(append);
  return{ok:true};
}
function addBranch_(p){if(!p.name)throw new Error('กรุณาระบุชื่อสาขา');const id='BR'+Date.now().toString().slice(-6);append_('Branches',{id,name:p.name,active:true});return{ok:true,id};}
function addStaff_(p){if(!p.name||!/^\d{4,6}$/.test(String(p.pin||'')))throw new Error('กรุณากรอกชื่อและ PIN 4–6 หลัก');const id='U'+Date.now().toString().slice(-6),salt=Utilities.getUuid()+Utilities.getUuid();append_('Staff',{id,name:String(p.name).trim(),pin:'',pinSalt:salt,pinHash:pinHash_(p.pin,salt),role:p.role||'cashier',branchId:p.branchId||'BR001',active:true});return{ok:true,id};}
function submitPaymentSlip_(p){
  const order=rows_('Orders').find(x=>String(x.id)===String(p.orderId));
  if(!order)throw new Error('ไม่พบออเดอร์');
  if(order.paymentStatus==='ชำระแล้ว')throw new Error('ออเดอร์นี้ชำระเงินแล้ว');
  const url=String(p.slipUrl||'');
  if(!/^https:\/\/drive\.google\.com\//.test(url))throw new Error('ไม่พบไฟล์สลิปที่อัปโหลด');
  const old=rows_('Payments').find(x=>String(x.orderId)===String(p.orderId));
  if(old) update_('Payments',old.id,{method:'พร้อมเพย์',amount:Number(order.total)||0,slipUrl:url,status:'รอตรวจสอบ',createdAt:new Date()});
  else append_('Payments',{id:Utilities.getUuid(),orderId:order.id,method:'พร้อมเพย์',amount:Number(order.total)||0,slipUrl:url,status:'รอตรวจสอบ',verifiedBy:'',createdAt:new Date()});
  update_('Orders',order.id,{paymentStatus:'รอตรวจสอบ',slipUrl:url});
  return{ok:true};
}
function verifyPayment_(p){
  const order=rows_('Orders').find(x=>String(x.id)===String(p.orderId));
  if(!order)throw new Error('ไม่พบออเดอร์');
  const pay=rows_('Payments').find(x=>String(x.orderId)===String(p.orderId));
  if(!pay||!pay.slipUrl)throw new Error('ยังไม่มีสลิปแนบ กรุณาแนบสลิปก่อนยืนยัน');
  if(pay.status==='ยืนยันแล้ว')return{ok:true,alreadyVerified:true};
  update_('Payments',pay.id,{status:'ยืนยันแล้ว',verifiedBy:p.verifiedBy||'ผู้จัดการ',verifiedAt:new Date()});
  update_('Orders',p.orderId,{paymentStatus:'ชำระแล้ว'});
  return{ok:true};
}


/** เริ่มอัปโหลดรูปภาพแบบแบ่งชิ้น เพื่อไม่ให้ URL JSONP ยาวเกินไป */
function imageUploadStart_(p) {
  const name=String(p.name||'image').replace(/[^\wก-๙.-]/g,'_').slice(0,90);
  const mime=String(p.mimeType||'image/jpeg');
  if(!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error('รองรับเฉพาะรูป JPG, PNG หรือ WEBP');
  const id='UP'+Utilities.getUuid().replace(/-/g,'');
  const meta={name,mime,purpose:p.purpose==='promptPayQR'?'promptPayQR':'product',productId:String(p.productId||'')};
  CacheService.getScriptCache().put('mellow_upload_meta_'+id,JSON.stringify(meta),21600);
  return {ok:true,uploadId:id};
}
function imageUploadChunk_(p) {
  const id=String(p.uploadId||''), index=Number(p.index), chunk=String(p.chunk||'');
  if(!/^UP[A-Fa-f0-9]+$/.test(id)||!Number.isInteger(index)||index<0) throw new Error('ข้อมูลอัปโหลดไม่ถูกต้อง');
  if(!chunk||chunk.length>40000) throw new Error('ขนาดข้อมูลรูปภาพแต่ละส่วนไม่ถูกต้อง');
  const cache=CacheService.getScriptCache();
  if(!cache.get('mellow_upload_meta_'+id)) throw new Error('หมดเวลาอัปโหลด กรุณาเลือกรูปใหม่');
  cache.put('mellow_upload_'+id+'_'+index,chunk,21600);
  return {ok:true,index};
}
function imageUploadFinish_(p) {
  const id=String(p.uploadId||''), count=Number(p.count);
  if(!/^UP[A-Fa-f0-9]+$/.test(id)||!Number.isInteger(count)||count<1||count>80) throw new Error('ข้อมูลอัปโหลดไม่ครบ');
  const cache=CacheService.getScriptCache(), metaRaw=cache.get('mellow_upload_meta_'+id);
  if(!metaRaw) throw new Error('หมดเวลาอัปโหลด กรุณาเลือกรูปใหม่');
  const meta=JSON.parse(metaRaw), chunks=[];
  for(let i=0;i<count;i++){
    const part=cache.get('mellow_upload_'+id+'_'+i);
    if(part===null) throw new Error('อัปโหลดรูปไม่ครบ กรุณาลองใหม่');
    chunks.push(part);
  }
  const bytes=Utilities.base64Decode(chunks.join(''));
  if(bytes.length>2500000) throw new Error('รูปภาพมีขนาดใหญ่เกิน 2.5 MB');
  const blob=Utilities.newBlob(bytes,meta.mime,meta.name);
  const file=mellowImageFolder_().createFile(blob);
  const fileId=file.getId();
  const url='https://drive.google.com/thumbnail?id='+fileId+'&sz=w1600';
  if(meta.purpose==='promptPayQR'){
    const sh=db_().getSheetByName('Settings');
    const vals=sh.getDataRange().getValues();
    let found=false;
    for(let r=1;r<vals.length;r++) if(vals[r][0]==='promptPayQR'){sh.getRange(r+1,2).setValue(url);found=true;break;}
    if(!found) sh.appendRow(['promptPayQR',url]);
  }
  // ล้างชิ้นข้อมูลชั่วคราว
  cache.remove('mellow_upload_meta_'+id);
  for(let i=0;i<count;i++) cache.remove('mellow_upload_'+id+'_'+i);
  return {ok:true,url,fileId,purpose:meta.purpose};
}



/** Shared image folder: configure public-link permission once, not for every image. */
function mellowImageFolder_() {
  const props = PropertiesService.getScriptProperties();
  let folderId = props.getProperty('MELLOW_POS_IMAGE_FOLDER_ID');
  if (folderId) {
    try { return DriveApp.getFolderById(folderId); }
    catch (e) { props.deleteProperty('MELLOW_POS_IMAGE_FOLDER_ID'); }
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    folderId = props.getProperty('MELLOW_POS_IMAGE_FOLDER_ID');
    if (folderId) {
      try { return DriveApp.getFolderById(folderId); }
      catch (e) { props.deleteProperty('MELLOW_POS_IMAGE_FOLDER_ID'); }
    }
    const folder = DriveApp.createFolder('MELLOW POS Images');
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    props.setProperty('MELLOW_POS_IMAGE_FOLDER_ID', folder.getId());
    return folder;
  } finally { lock.releaseLock(); }
}

/** อัปโหลดภาพด้วย POST body เพื่อหลีกเลี่ยงข้อจำกัดความยาว URL */
function saveImageDirect_(p) {
  const id=String(p.uploadId||'');
  if(!/^IMG[A-Za-z0-9_-]{8,80}$/.test(id)) throw new Error('รหัสอัปโหลดไม่ถูกต้อง');
  const mime=String(p.mimeType||'');
  if(!/^image\/(jpeg|png|webp)$/.test(mime)) throw new Error('รองรับเฉพาะ JPG, PNG หรือ WEBP');
  const base64=String(p.base64||'');
  if(!base64||base64.length>3400000) throw new Error('รูปภาพมีขนาดใหญ่เกิน 2.5 MB');
  const bytes=Utilities.base64Decode(base64);
  if(bytes.length>2500000) throw new Error('รูปภาพมีขนาดใหญ่เกิน 2.5 MB');
  const name=String(p.name||'mellow-image').replace(/[^\wก-๙.-]/g,'_').slice(0,90);
  const file=mellowImageFolder_().createFile(Utilities.newBlob(bytes,mime,name));
  const url='https://drive.google.com/thumbnail?id='+file.getId()+'&sz=w1600';
  if(p.purpose==='promptPayQR') {
    const sh=db_().getSheetByName('Settings'), vals=sh.getDataRange().getValues();
    let found=false;
    for(let r=1;r<vals.length;r++) if(vals[r][0]==='promptPayQR'){sh.getRange(r+1,2).setValue(url);found=true;break;}
    if(!found) sh.appendRow(['promptPayQR',url]);
  }
  return {ok:true,url,fileId:file.getId(),purpose:p.purpose||'product'};
}
function imageUploadStatus_(p) {
  const id=String(p.uploadId||'');
  const raw=CacheService.getScriptCache().get('mellow_image_status_'+id);
  return raw?JSON.parse(raw):{ok:true,pending:true};
}


/** บันทึกสูตรคำนวณต้นทุนลง Google Sheets */
function saveCostRecipe_(p) {
  const name=String(p.name||'').trim();
  if(!name) throw new Error('กรุณาตั้งชื่อสูตร');
  const ingredients=(p.ingredients||[]).map(x=>({
    name:String(x.name||'').trim(),
    qty:Math.max(0,Number(x.qty)||0),
    unitCost:Math.max(0,Number(x.unitCost)||0)
  })).filter(x=>x.name);
  if(!ingredients.length) throw new Error('กรุณาเพิ่มวัตถุดิบอย่างน้อย 1 รายการ');
  const servings=Math.max(1,Number(p.servings)||1);
  const target=Math.min(100,Math.max(1,Number(p.targetFoodCost)||30));
  const id=p.id||'CR'+Utilities.getUuid().slice(0,10);
  const old=p.id?rows_('CostRecipes').find(x=>String(x.id)===String(p.id)):null;
  const obj={
    id,branchId:p.branchId||'BR001',name,
    ingredients:JSON.stringify(ingredients),servings,
    packCost:Math.max(0,Number(p.packCost)||0),
    otherCost:Math.max(0,Number(p.otherCost)||0),
    targetFoodCost:target,createdAt:old?.createdAt||new Date(),
    updatedAt:new Date(),active:true
  };
  if(old) update_('CostRecipes',id,obj); else append_('CostRecipes',obj);
  return {ok:true,id};
}
function deleteCostRecipe_(p) {
  if(!p.id) throw new Error('ไม่พบสูตรที่ต้องการลบ');
  update_('CostRecipes',p.id,{active:false});
  return {ok:true};
}


/** บันทึกหลายโต๊ะพร้อมกัน โดยไม่สร้างชื่อซ้ำในสาขาเดียวกัน */
function saveTableQRs_(p) {
  const branchId=String(p.branchId||'BR001');
  if(!rows_('Branches').some(b=>String(b.id)===branchId&&b.active!==false)) throw new Error('ไม่พบสาขาที่เลือก');
  const names=[...new Set((p.names||[]).map(x=>String(x||'').trim()).filter(Boolean))];
  if(!names.length) throw new Error('กรุณาระบุชื่อโต๊ะอย่างน้อย 1 โต๊ะ');
  if(names.length>100) throw new Error('เพิ่มได้ครั้งละไม่เกิน 100 โต๊ะ');
  if(names.some(n=>n.length>60)) throw new Error('ชื่อโต๊ะต้องไม่เกิน 60 ตัวอักษร');
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const existing=rows_('TableQRs').filter(x=>String(x.branchId)===branchId);
    const existingNames=new Set(existing.filter(x=>x.active!==false).map(x=>String(x.tableName).toLowerCase()));
    const added=[],skipped=[];
    names.forEach(name=>{
      if(existingNames.has(name.toLowerCase())){skipped.push(name);return;}
      const old=existing.find(x=>String(x.tableName).toLowerCase()===name.toLowerCase());
      if(old) update_('TableQRs',old.id,{active:true,updatedAt:new Date()});
      else append_('TableQRs',{id:'TQ'+Utilities.getUuid().slice(0,10),branchId,tableName:name,active:true,createdAt:new Date(),updatedAt:new Date()});
      existingNames.add(name.toLowerCase());added.push(name);
    });
    return {ok:true,added,skipped};
  } finally {lock.releaseLock();}
}
function deleteTableQR_(p) {
  const row=rows_('TableQRs').find(x=>String(x.id)===String(p.id)&&String(x.branchId)===String(p.branchId||'BR001'));
  if(!row)throw new Error('ไม่พบโต๊ะที่ต้องการลบ');
  update_('TableQRs',row.id,{active:false,updatedAt:new Date()});
  return {ok:true};
}
function renameTableQR_(p) {
  const name=String(p.tableName||'').trim();
  if(!name||name.length>60)throw new Error('กรุณาระบุชื่อโต๊ะไม่เกิน 60 ตัวอักษร');
  const branchId=String(p.branchId||'BR001');
  const row=rows_('TableQRs').find(x=>String(x.id)===String(p.id)&&String(x.branchId)===branchId);
  if(!row)throw new Error('ไม่พบโต๊ะที่ต้องการแก้ไข');
  const duplicate=rows_('TableQRs').some(x=>String(x.branchId)===branchId&&x.active!==false&&String(x.id)!==String(p.id)&&String(x.tableName).toLowerCase()===name.toLowerCase());
  if(duplicate)throw new Error('มีชื่อโต๊ะนี้แล้ว');
  update_('TableQRs',row.id,{tableName:name,updatedAt:new Date()});
  return {ok:true};
}
