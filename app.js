/* MELLOW POS — หน้าร้านแบบ Responsive */
const $=s=>document.querySelector(s);const money=n=>'฿'+Number(n||0).toLocaleString('th-TH',{maximumFractionDigits:2});
let cachedData={};
try{cachedData=JSON.parse(localStorage.getItem('mellow_data_cache')||'{}')||{};}catch(_){}
const deviceParams=new URLSearchParams(location.search);const requestedMode=deviceParams.get('mode')||'';const savedDeviceMode=localStorage.getItem('mellow_device_mode')||'';const deviceId=localStorage.getItem('mellow_device_id')||('DEV-'+(crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2)));localStorage.setItem('mellow_device_id',deviceId);const modePages={cashier:'pos',kitchen:'kitchen',manager:'reports'};const state={api:localStorage.getItem('mellow_api')||'',sessionToken:localStorage.getItem('mellow_session')||'',branch:localStorage.getItem('mellow_branch')||'BR001',user:localStorage.getItem('mellow_user')||'เจ้าของร้าน',role:localStorage.getItem('mellow_role')||'',page:modePages[requestedMode]||localStorage.getItem('mellow_page')||'pos',deviceMode:requestedMode||savedDeviceMode||'all',data:{products:[],orders:[],branches:[],settings:{},optionSets:[],tableQRs:[],categories:[],...cachedData},cart:[],editingOrderId:'',saleChannel:'ทานที่ร้าน',saleTable:'',category:'ทั้งหมด',search:'',refresh:null,hasLoaded:!!cachedData.products,loading:false,lastDataSignature:'',knownOrderIds:null,uiBusy:0,pendingRender:false};
let syncErrorNotified=false;
const nav=[['pos','▦','ขายหน้าร้าน'],['orders','☷','ออเดอร์'],['kitchen','♨','ห้องครัว'],['products','□','เมนูสินค้า'],['costing','฿','คำนวณต้นทุน'],['reports','▥','รายงาน'],['settings','⚙','ตั้งค่า']];
function api(action,payload={}){payload={...payload};if(action!=='login'&&state.sessionToken)payload.sessionToken=state.sessionToken;return new Promise((resolve,reject)=>{if(!state.api){reject(new Error('ยังไม่ได้ตั้งค่า URL ของ Apps Script'));return;}const data=btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const cb='mcb'+Date.now()+Math.floor(Math.random()*1000),s=document.createElement('script'),timer=setTimeout(()=>{delete window[cb];s.remove();reject(new Error('เชื่อมต่อไม่สำเร็จ กรุณาตรวจ URL หรืออินเทอร์เน็ต'));},9000);window[cb]=r=>{clearTimeout(timer);delete window[cb];s.remove();r&&r.ok?resolve(r):(r?.error&&/เข้าสู่ระบบ|หมดเวลา/.test(r.error)?(clearSession(),renderLogin(),reject(new Error(r.error))):reject(new Error(r?.error||'เกิดข้อผิดพลาด')));};s.src=`${state.api.replace(/\/$/,'')}?action=${encodeURIComponent(action)}&data=${encodeURIComponent(data)}&callback=${cb}`;s.onerror=()=>{clearTimeout(timer);delete window[cb];reject(new Error('ไม่สามารถเชื่อมต่อ Apps Script'));};document.body.appendChild(s);});}
function toast(msg){let n=$('#toast');if(!n){n=document.createElement('div');n.id='toast';n.style='position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#173b32;color:white;padding:12px 18px;border-radius:12px;z-index:20;box-shadow:0 5px 25px #0002';document.body.appendChild(n);}n.textContent=msg;n.hidden=false;setTimeout(()=>n.hidden=true,2600);}
async function withBusy(button,task,label='กำลังดำเนินการ…'){if(button?.dataset.busy==='1')return;const old=button?.textContent;if(button){button.dataset.busy='1';button.disabled=true;button.textContent=label;button.setAttribute('aria-busy','true');}try{return await task();}finally{if(button){button.disabled=false;button.textContent=old;delete button.dataset.busy;button.removeAttribute('aria-busy');}}}
async function load(options={}) {
  if(!state.api){renderSetup();return;}
  if(state.loading)return;
  state.loading=true;
  try{
    const d=await api('bootstrap',{branchId:state.branch});
    syncErrorNotified=false;
    const signature=JSON.stringify(d);
    const incoming=(d.orders||[]).map(o=>String(o.id));
    if(state.knownOrderIds!==null){const fresh=(d.orders||[]).filter(o=>!state.knownOrderIds.includes(String(o.id))&&['รอรับออเดอร์','รอทำ'].includes(o.status));if(fresh.length&&localStorage.getItem('mellow_sound')!=='off'){playNewOrderSound();if('Notification'in window&&Notification.permission==='granted')new Notification('มีออเดอร์ใหม่',{body:fresh.length+' รายการ · '+fresh.map(o=>'#'+o.orderNo).join(', ')});}}
    state.knownOrderIds=incoming;
    state.data=d;state.hasLoaded=true;
    try{localStorage.setItem('mellow_data_cache',JSON.stringify(d));}catch(_){}
    // Do not replace the page while a modal or an upload is active.
    // Background polling used to remove the product form mid-upload, so the
    // completion handler then tried to write to a missing #fImage element.
    const modalOpen=!!document.querySelector('.modal-back');
    if(state.uiBusy>0||modalOpen){
      if(!options.silent||signature!==state.lastDataSignature)state.pendingRender=true;
    }else if(!options.silent||signature!==state.lastDataSignature||state.pendingRender){
      state.lastDataSignature=signature;state.pendingRender=false;render();
    }
  }catch(e){
    // หากเคยเชื่อมต่อแล้ว อย่าพากลับไปหน้ากรอก URL เพราะอาจเป็นแค่อินเทอร์เน็ตสะดุด
    if(!state.hasLoaded)render();
    if(!syncErrorNotified){toast('เชื่อมต่อข้อมูลไม่สำเร็จ: '+e.message+' · ระบบจะลองเชื่อมต่อใหม่อัตโนมัติ');syncErrorNotified=true;}
  }finally{state.loading=false;}
}
function clearSession(){state.sessionToken='';state.user='';state.role='';localStorage.removeItem('mellow_session');localStorage.removeItem('mellow_user');localStorage.removeItem('mellow_role');}
async function changePinPrompt(){
  const oldPin=prompt('กรอก PIN ปัจจุบัน'); if(oldPin===null)return;
  const newPin=prompt('กำหนด PIN ใหม่ 4–6 หลัก'); if(newPin===null)return;
  const confirmPin=prompt('กรอก PIN ใหม่อีกครั้งเพื่อยืนยัน'); if(confirmPin===null)return;
  if(newPin!==confirmPin)return toast('PIN ใหม่ทั้งสองครั้งไม่ตรงกัน');
  if(!/^\d{4,6}$/.test(newPin))return toast('PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก');
  try{await api('changePin',{oldPin,newPin});toast('เปลี่ยน PIN เรียบร้อยแล้ว');}catch(e){toast(e.message);}
}
async function logout(){try{await api('logout',{});}catch(_){}clearSession();renderLogin();}
function renderLogin(message=''){
  $('#app').innerHTML=`<div class="setup"><div class="setup-card"><img src="assets/icon.svg" width="65"><h1>MELLOW POS</h1><p>เข้าสู่ระบบพนักงาน</p>${message?`<div class="notice">${esc(message)}</div>`:''}<label>PIN พนักงาน<input id="loginPin" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" placeholder="PIN 4–6 หลัก"></label><button class="btn wide" id="loginButton">เข้าสู่ระบบ</button><p class="muted">ลืม PIN เจ้าของร้าน? ดูวิธีกู้คืนใน README โดยใช้ Apps Script ของร้าน</p></div></div>`;
  const submit=async()=>{const pin=$('#loginPin').value.trim();const b=$('#loginButton');if(!/^\d{4,6}$/.test(pin))return toast('กรุณากรอก PIN 4–6 หลัก');b.disabled=true;b.textContent='กำลังตรวจสอบ…';try{const r=await api('login',{pin});state.sessionToken=r.token;state.user=r.user.name;state.role=r.user.role;state.branch=r.user.branchId||'BR001';localStorage.setItem('mellow_session',r.token);localStorage.setItem('mellow_user',state.user);localStorage.setItem('mellow_role',state.role);localStorage.setItem('mellow_branch',state.branch);await load();}catch(e){renderLogin(e.message);}finally{if($('#loginButton')){$('#loginButton').disabled=false;$('#loginButton').textContent='เข้าสู่ระบบ';}}};
  $('#loginButton').onclick=submit;$('#loginPin').addEventListener('keydown',e=>{if(e.key==='Enter')submit();});
}
function renderDevicePicker(){
 const modes=[['cashier','เครื่องรับออเดอร์','shopping-cart','พนักงานรับรายการและชำระเงิน'],['kitchen','จอครัว','chef-hat','ดูคิวและสถานะอาหาร'],['manager','เครื่องผู้จัดการ','monitor','จัดการร้าน รายงาน และสต็อก'],['customer','จอฝั่งลูกค้า','users','แสดงรายการที่กำลังสั่ง']];
 const remembered=localStorage.getItem('mellow_device_mode');
 $('#app').innerHTML=`<div class="setup"><div class="setup-card" style="width:min(560px,94vw);max-width:560px"><img src="assets/icon.svg" width="65"><h1>MELLOW POS</h1><p>เลือกประเภทการใช้งานของอุปกรณ์นี้</p><div class="device-mode-grid">${modes.map(([id,name,ic,desc])=>`<button type="button" class="device-mode-card" data-pick-mode="${id}"><span class="device-mode-icon">${ic==='shopping-cart'?'🛒':ic==='chef-hat'?'👨‍🍳':ic==='monitor'?'🖥️':'👥'}</span><b>${name}</b><small>${desc}</small></button>`).join('')}</div><label class="device-remember"><input id="rememberDeviceMode" type="checkbox" ${remembered?'checked':''}> จำประเภทการใช้งานไว้บนเครื่องนี้</label><p class="muted">หากไม่เลือกจำ ระบบจะแสดงหน้านี้ทุกครั้งที่เปิดเว็บ</p><button class="btn secondary wide" id="devicePickerCancel">กลับ</button></div></div>`;
 document.querySelectorAll('[data-pick-mode]').forEach(b=>b.onclick=()=>selectDeviceMode(b.dataset.pickMode));
 $('#devicePickerCancel').onclick=()=>{if(state.sessionToken){state.page=modePages[state.deviceMode]||'pos';render();}else renderLogin();};
}
function selectDeviceMode(mode){
 const remember=$('#rememberDeviceMode')?.checked;
 if(remember)localStorage.setItem('mellow_device_mode',mode);else localStorage.removeItem('mellow_device_mode');
 state.deviceMode=mode;
 if(mode==='customer'){
   const u=new URL('customer-display.html',location.href);u.search='';u.searchParams.set('branch',state.branch);u.searchParams.set('displayKey',getDisplayKey());if(state.api)u.searchParams.set('api',state.api);
   location.href=u.toString();return;
 }
 state.page=modePages[mode]||'pos';
 if(state.sessionToken){render();load({silent:true});}else renderLogin();
}
function renderSetup(err=''){
  $('#app').innerHTML=`<div class="setup"><div class="setup-card"><img src="assets/icon.svg" width="65"><h1>MELLOW POS</h1><p>เชื่อมต่อ Google Sheets และ Apps Script ครั้งแรกเท่านั้น</p>${err?`<div class="notice">${esc(err)}</div>`:''}<label>URL เว็บแอป Apps Script</label><input id="apiUrl" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(state.api)}"><button class="btn wide" id="connect">บันทึกและเชื่อมต่อ</button><p class="muted">ระบบจะจำ URL ไว้ในอุปกรณ์นี้ ครั้งต่อไปไม่ต้องกรอกใหม่</p></div></div>`;
  $('#connect').onclick=()=>{
    const url=$('#apiUrl').value.trim().replace(/\/$/,'');
    if(!/^https:\/\/script\.google\.com\/macros\/s\/[^\s]+\/exec$/.test(url))return toast('กรุณาใส่ Web App URL ที่ลงท้ายด้วย /exec');
    state.api=url;localStorage.setItem('mellow_api',url);state.hasLoaded=false;state.data={products:[],orders:[],branches:[],settings:{},optionSets:[]};
    render();load();
  };
}
function render(){const d=state.data;$('#app').innerHTML=`<div class="shell"><aside class="sidebar"><div class="brand"><img src="assets/icon.svg"><div><b>MELLOW POS</b><small>CAFE & RESTAURANT</small></div></div><select class="branch-select" id="branch" ${state.role==='owner'?'':'disabled'}>${(d.branches||[]).map(b=>`<option value="${b.id}" ${b.id===state.branch?'selected':''}>${esc(b.name)}</option>`).join('')}</select><nav class="nav">${nav.map(([id,ic,t])=>`<button data-page="${id}" class="${state.page===id?'active':''}">${ic}<span> ${t}</span></button>`).join('')}</nav><div class="side-bottom">● เชื่อมต่อ Google Sheets<br>ผู้ใช้: ${esc(state.user)}</div></aside><main class="main"><header class="topbar"><h1>${nav.find(x=>x[0]===state.page)?.[2]||'MELLOW POS'}</h1><div class="top-actions"><span class="muted">${esc(d.settings?.shopName||'Mellow Café')}</span><button class="btn secondary small" id="deviceSetup">เปลี่ยนประเภทเครื่อง</button><button class="btn secondary small" id="changePin">เปลี่ยน PIN</button><button class="btn secondary small" id="refresh">↻ ซิงค์</button><button class="btn secondary small" id="logout">ออกจากระบบ</button></div></header><section class="content">${pageHTML()}</section></main></div>`;
$('#branch').onchange=e=>{state.branch=e.target.value;localStorage.setItem('mellow_branch',state.branch);load();};document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>{state.page=b.dataset.page;localStorage.setItem('mellow_page',state.page);render();});$('#refresh').onclick=load;$('#logout').onclick=logout;$('#changePin')?.addEventListener('click',changePinPrompt);$('#deviceSetup').onclick=renderDevicePicker;wire();publishCustomerDisplay();}
function pageHTML(){switch(state.page){case'pos':return posHTML();case'orders':return ordersHTML();case'kitchen':return kitchenHTML();case'products':return productsHTML();case'costing':return costingHTML();case'reports':return reportsHTML();case'settings':return settingsHTML();default:return posHTML();}}
function productGridHTML(){const prods=state.data.products.filter(p=>(state.category==='ทั้งหมด'||p.category===state.category)&&String(p.name).toLowerCase().includes(state.search.toLowerCase()));return prods.map(p=>`<article class="product-card"><div class="product-photo">${p.image?`<img src="${esc(p.image)}">`:'☕'}</div><div class="product-info"><b>${esc(p.name)}</b><div class="product-foot"><span>${money(p.price)}</span><button class="add" data-add="${p.id}">+</button></div></div></article>`).join('')||'<div class="empty">ยังไม่มีสินค้าในหมวดนี้</div>'; }
function posHTML(){
 const cats=['ทั้งหมด',...(state.data.categories||[]).map(c=>c.name),...state.data.products.map(p=>p.category).filter(c=>!(state.data.categories||[]).some(x=>x.name===c))].filter((x,i,a)=>a.indexOf(x)===i);
 const total=state.cart.reduce((s,x)=>s+x.price*x.qty,0);
 return `<div class="pos-layout"><div><div class="toolbar"><input class="field" id="search" placeholder="ค้นหาเมนู…" value="${esc(state.search)}"><button class="btn secondary" id="scanBarcode">▣ สแกนบาร์โค้ด</button><button class="btn secondary" id="openCustomerDisplay">จอลูกค้า</button><button class="btn secondary" id="showHeldBills">บิลที่พักไว้</button><button class="btn secondary" id="newOrder">+ ออเดอร์ใหม่</button></div>
 <div class="form-grid" style="margin:10px 0"><label>รูปแบบบริการ<select id="saleChannel"><option value="ทานที่ร้าน" ${state.saleChannel==='ทานที่ร้าน'?'selected':''}>ทานที่ร้าน</option><option value="กลับบ้าน" ${state.saleChannel==='กลับบ้าน'?'selected':''}>สั่งกลับบ้าน</option><option value="จัดส่ง/ไรเดอร์" ${state.saleChannel==='จัดส่ง/ไรเดอร์'?'selected':''}>จัดส่ง / ไรเดอร์</option></select></label><label>โต๊ะ / จุดรับสินค้า<input id="saleTable" list="mellowTableOptions" value="${esc(state.saleTable)}" placeholder="เลือกหรือพิมพ์ชื่อโต๊ะ"><datalist id="mellowTableOptions">${(state.data.tableQRs||[]).map(t=>`<option value="${esc(t.tableName)}"></option>`).join('')}</datalist></label></div>
 <div class="categories">${cats.map(c=>`<button class="${state.category===c?'active':''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div><div class="grid products">${productGridHTML()}</div></div>
 <aside class="panel cart"><h2>รายการสั่งซื้อ (${state.cart.reduce((s,x)=>s+x.qty,0)})</h2>${state.cart.map((x,i)=>`<div class="cart-row"><div><b>${esc(x.name)}</b><small>${money(x.price)} / รายการ</small>${x.options?.length?`<small>${x.options.map(o=>esc(o.setName+": "+o.name)).join(" · ")}</small>`:""}<div class="qty"><button data-dec="${i}">−</button><b>${x.qty}</b><button data-inc="${i}">+</button><button class="btn danger small" data-remove-cart="${i}">ลบ</button></div></div><b>${money(x.price*x.qty)}</b></div>`).join('')||'<div class="empty">เลือกเมนูเพื่อเริ่มออเดอร์</div>'}
 <div class="total-line"><span>รวม</span><b>${money(total)}</b></div><button class="btn wide" id="checkout" ${!state.cart.length?'disabled':''}>${state.editingOrderId?'บันทึกการแก้ไขออเดอร์':'ส่งออเดอร์ / รับชำระ'} · ${money(total)}</button><button class="btn secondary wide" id="holdOrder" ${!state.cart.length||state.editingOrderId?'disabled':''}>พักบิล / พักโต๊ะ</button></aside></div>`;
}
function ordersHTML(){const rows=state.data.orders||[];return `<div class="stats"><div class="stat"><span>ออเดอร์ที่โหลด</span><strong>${rows.length}</strong></div><div class="stat"><span>รอชำระ/แนบสลิป</span><strong>${rows.filter(x=>['รอชำระ','รอตรวจสอบ'].includes(x.paymentStatus)).length}</strong></div><div class="stat"><span>กำลังทำ</span><strong>${rows.filter(x=>x.status==='กำลังทำ').length}</strong></div><div class="stat"><span>เสร็จแล้ว</span><strong>${rows.filter(x=>x.status==='เสร็จแล้ว').length}</strong></div></div><div class="panel"><h2>รายการออเดอร์ล่าสุด</h2><div class="table-wrap"><table><thead><tr><th>เลขที่</th><th>ช่องทาง</th><th>ยอดรวม</th><th>ชำระเงิน</th><th>สถานะ</th><th>หลักฐาน/จัดการ</th></tr></thead><tbody>${rows.map(o=>`<tr><td>${esc(o.orderNo)}</td><td>${esc(o.channel)}${o.tableName?' · '+esc(o.tableName):''}<small style="display:block">${o.createdAt?new Date(o.createdAt).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'}):''}${o.servedAt?' · ใช้บริการ '+Math.max(0,Math.round((new Date(o.servedAt)-new Date(o.createdAt))/60000))+' นาที':''}</small></td><td>${money(o.total)}</td><td><span class="pill">${esc(o.paymentStatus)}</span></td><td><span class="pill">${esc(o.status)}</span></td><td>${o.slipUrl?`<a href="${esc(o.slipUrl)}" target="_blank" rel="noopener">ดูสลิป</a>`:''}${['รอชำระ','รอตรวจสอบ'].includes(o.paymentStatus)?` <button class="btn secondary small" data-slip="${o.id}">แนบสลิป</button>`:''}${o.paymentStatus==='รอตรวจสอบ'?` <button class="btn small" data-paid="${o.id}">ยืนยันรับเงิน</button>`:''} <button class="btn secondary small" data-print-order="${o.id}">พิมพ์บิล</button> <button class="btn secondary small" data-next="${o.id}">เลื่อนสถานะ</button> ${!['ยกเลิก','ส่งมอบ'].includes(o.status)&&o.paymentStatus!=='ชำระแล้ว'?`<button class="btn secondary small" data-edit-order="${o.id}">เพิ่ม/แก้เมนู</button>`:''}${o.status==='พักบิล'?`<button class="btn small" data-resume-order="${o.id}">เรียกบิล / ส่งครัว</button>`:''}${!['ยกเลิก','ส่งมอบ'].includes(o.status)?`<button class="btn secondary small" data-move-table="${o.id}">ย้ายโต๊ะ</button><button class="btn danger small" data-cancel-order="${o.id}">ยกเลิก</button>`:''}${o.paymentStatus!=='ชำระแล้ว'?` <button class="btn danger small" data-delete-order="${o.id}">ลบ</button>`:''}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">ยังไม่มีออเดอร์</td></tr>'}</tbody></table></div></div>`;}
function kitchenHTML(){const rows=state.data.orders||[],items=state.data.orderItems||[],cols=[['รอรับออเดอร์','รอทำ'],['กำลังทำ'],['เสร็จแล้ว','พร้อมรับ']];return `<div class="kitchen-toolbar"><span class="pill">อัปเดตอัตโนมัติประมาณทุก 2 วินาที</span><button class="btn secondary small" id="kitchenRefresh">↻ รีเฟรชตอนนี้</button></div><div class="grid kitchen">${cols.map((c,i)=>`<div class="kitchen-col"><h3>${['🕒 รอทำ','♨ กำลังทำ','✓ พร้อมรับ'][i]} <span>${rows.filter(o=>c.includes(o.status)).length}</span></h3>${rows.filter(o=>c.includes(o.status)).map(o=>{const lines=items.filter(x=>String(x.orderId)===String(o.id));return `<div class="order-card"><h4>#${esc(o.orderNo)} · ${esc(o.tableName||o.channel)}</h4><small>${esc(o.channel||'')} · ${new Date(o.createdAt).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'})}</small><ul class="kitchen-items">${lines.map(x=>`<li><b>${Number(x.qty)}×</b> ${esc(x.name)} ${x.options?.length?`<small>(${x.options.map(z=>esc(z.name)).join(', ')})</small>`:''}${x.note?`<em>หมายเหตุ: ${esc(x.note)}</em>`:''}</li>`).join('')||'<li class="muted">ไม่มีรายละเอียดรายการ</li>'}</ul>${o.note?`<p class="kitchen-note">หมายเหตุออเดอร์: ${esc(o.note)}</p>`:''}<div class="kitchen-actions"><button class="btn wide small" data-next="${o.id}">${['เริ่มทำ','ทำเสร็จ','ส่งมอบ'][i]}</button><button class="btn secondary wide small" data-print-kitchen="${o.id}">พิมพ์ใบครัว</button><button class="btn danger wide small" data-cancel-order="${o.id}">ยกเลิกออเดอร์</button></div></div>`}).join('')||'<p class="muted">ไม่มีรายการ</p>'}</div>`).join('')}</div>`;}
function productsHTML(){const sets=state.data.optionSets||[];return `<div class="panel"><div class="toolbar"><h2 style="margin:auto auto auto 0">เมนูสินค้า</h2><button class="btn secondary" id="manageCategories">จัดการหมวดหมู่</button><button class="btn secondary" id="manageOptionSets">จัดการชุดตัวเลือก</button><button class="btn" id="addProduct">+ เพิ่มสินค้า</button></div><div class="notice">ควบคุมสต็อกทุกสินค้า • ชุดตัวเลือกกลางสามารถนำไปใช้กับหลายเมนูได้</div><div class="table-wrap"><table><thead><tr><th>ชื่อสินค้า</th><th>บาร์โค้ด</th><th>หมวดหมู่</th><th>ราคา</th><th>คงเหลือ</th><th>ชุดตัวเลือก</th><th>จัดการ</th></tr></thead><tbody>${state.data.products.map(p=>{const ids=parseOptions(p.options);const names=sets.filter(s=>ids.includes(String(s.id))).map(s=>s.name);return `<tr><td>${esc(p.name)}</td><td>${esc(p.barcode||'—')}</td><td>${esc(p.category)}</td><td>${money(p.price)}</td><td><span class="${Number(p.stock)<=5?'stock-low':''}">${Number(p.stock)||0}</span></td><td>${names.length?names.map(esc).join(', '):'<span class="muted">ไม่มี</span>'}</td><td><button class="btn secondary small" data-edit="${p.id}">แก้ไข</button> <button class="btn danger small" data-del="${p.id}">ลบ</button></td></tr>`}).join('')}</tbody></table></div></div>`;}
function reportsHTML(){const rows=(state.data.orders||[]).filter(o=>o.status!=='ยกเลิก'),sum=rows.reduce((s,o)=>s+Number(o.total||0),0);return `<div class="stats"><div class="stat"><span>ยอดขายในรายการที่โหลด</span><strong>${money(sum)}</strong></div><div class="stat"><span>จำนวนบิล</span><strong>${rows.length}</strong></div><div class="stat"><span>ยอดเฉลี่ยต่อบิล</span><strong>${money(rows.length?sum/rows.length:0)}</strong></div><div class="stat"><span>สาขาที่เลือก</span><strong>${esc(state.data.branches.find(b=>b.id===state.branch)?.name||'')}</strong></div></div><div class="panel"><h2>สรุปยอดขายตามออเดอร์ล่าสุด</h2><p class="muted">ข้อมูลชุดนี้คำนวณจากออเดอร์ 100 รายการล่าสุดของสาขาที่เลือก</p><div class="table-wrap"><table><thead><tr><th>เลขที่</th><th>วันที่</th><th>ช่องทาง</th><th>ยอดสุทธิ</th><th>จัดการ</th></tr></thead><tbody>${rows.map(o=>`<tr><td>${esc(o.orderNo)}</td><td>${new Date(o.createdAt).toLocaleString('th-TH')}</td><td>${esc(o.channel)}${o.tableName?' · '+esc(o.tableName):''}<small style="display:block">${o.createdAt?new Date(o.createdAt).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'}):''}${o.servedAt?' · ใช้บริการ '+Math.max(0,Math.round((new Date(o.servedAt)-new Date(o.createdAt))/60000))+' นาที':''}</small></td><td>${money(o.total)}</td><td>${o.status!=='ส่งมอบ'&&o.paymentStatus!=='ชำระแล้ว'?`<button class="btn danger small" data-cancel-order="${o.id}">ลบรายการ</button>`:'—'}</td></tr>`).join('')}</tbody></table></div></div>`;}
function costingHTML(){
  return `<div class="costing-wrap">
    <div class="panel cost-intro"><h2>เครื่องคำนวณต้นทุนเมนู</h2><p class="muted">คำนวณต้นทุนวัตถุดิบต่อสูตร ต้นทุนต่อจาน และราคาขายแนะนำ พร้อมบันทึกสูตรไว้ใน Google Sheets เพื่อเปิดใช้ข้ามอุปกรณ์</p><div class="toolbar cost-recipe-toolbar"><select id="savedCostRecipe" class="field"><option value="">เลือกสูตรที่บันทึกไว้</option>${(state.data.costRecipes||[]).map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select><button class="btn secondary" id="loadCostRecipe" type="button">เปิดสูตร</button><button class="btn" id="saveCostRecipe" type="button">บันทึกสูตร</button></div></div>
    <div class="panel"><div class="form-grid cost-recipe-name"><label>ชื่อสูตร / ชื่อเมนู<input id="costRecipeName" placeholder="เช่น ลาเต้เย็น 16 oz"></label></div><div class="toolbar cost-toolbar"><h2 style="margin:auto auto auto 0">วัตถุดิบในสูตร</h2><button class="btn secondary" id="addIngredient">+ เพิ่มวัตถุดิบ</button></div>
      <div class="table-wrap"><table class="cost-table"><thead><tr><th>วัตถุดิบ</th><th>ปริมาณที่ใช้</th><th>ต้นทุนต่อหน่วย (บาท)</th><th>ต้นทุนรวม</th><th></th></tr></thead><tbody id="ingredientRows">
      ${[['เมล็ดกาแฟ',18,0.8],['นมสด',150,0.12],['น้ำเชื่อม',10,0.15]].map((x,i)=>costIngredientRow(...x,i)).join('')}
      </tbody></table></div>
      <div class="form-grid cost-settings"><label>จำนวนเสิร์ฟต่อสูตร<input id="costServings" type="number" min="1" step="1" value="1"></label><label>เปอร์เซ็นต์ต้นทุนเป้าหมาย (%)<input id="targetFoodCost" type="number" min="1" max="100" step="1" value="30"></label><label>บรรจุภัณฑ์ต่อเสิร์ฟ (บาท)<input id="packCost" type="number" min="0" step="0.01" value="0"></label><label>ค่าใช้จ่ายอื่นต่อเสิร์ฟ (บาท)<input id="otherCost" type="number" min="0" step="0.01" value="0"></label></div>
    </div>
    <div class="grid cost-results">
      <div class="stat"><span>ต้นทุนวัตถุดิบต่อสูตร</span><strong id="batchCost">฿0</strong></div>
      <div class="stat"><span>ต้นทุนต่อเสิร์ฟรวมแพ็กเกจ</span><strong id="unitCost">฿0</strong></div>
      <div class="stat"><span>ราคาขายแนะนำ</span><strong id="suggestPrice">฿0</strong></div>
      <div class="stat"><span>กำไรขั้นต้นต่อเสิร์ฟ (ตามราคาแนะนำ)</span><strong id="grossProfit">฿0</strong></div>
    </div>
    <div class="panel cost-note"><b>วิธีใช้:</b> กรอกปริมาณวัตถุดิบที่ใช้จริง และต้นทุนต่อหน่วย เช่น กรัมละ 0.80 บาท หรือมิลลิลิตรละ 0.12 บาท ระบบจะคำนวณให้ทันที ราคาขายแนะนำเป็นการประมาณจากเปอร์เซ็นต์ต้นทุนเป้าหมาย ไม่รวมค่าแรง ค่าเช่า ภาษี หรือค่าธรรมเนียมแพลตฟอร์ม เว้นแต่กรอกไว้ในค่าใช้จ่ายอื่น</div>
  </div>`;
}
function costIngredientRow(name='',qty=0,unitCost=0,i=0){
  return `<tr class="ingredient-row"><td><input class="cost-name" placeholder="ชื่อวัตถุดิบ" value="${esc(name)}"></td><td><input class="cost-qty" type="number" min="0" step="0.001" value="${qty}"></td><td><input class="cost-unit" type="number" min="0" step="0.0001" value="${unitCost}"></td><td class="cost-line">฿0</td><td><button class="btn danger small remove-ingredient" type="button">ลบ</button></td></tr>`;
}
function calculateCost(){
  const rows=[...document.querySelectorAll('.ingredient-row')];
  const batch=rows.reduce((sum,r)=>sum+(Number(r.querySelector('.cost-qty').value)||0)*(Number(r.querySelector('.cost-unit').value)||0),0);
  const servings=Math.max(1,Number($('#costServings')?.value)||1);
  const pack=Number($('#packCost')?.value)||0, other=Number($('#otherCost')?.value)||0;
  const unit=batch/servings+pack+other;
  const target=Math.min(100,Math.max(1,Number($('#targetFoodCost')?.value)||30));
  const price=unit/(target/100), profit=price-unit;
  rows.forEach(r=>{const line=(Number(r.querySelector('.cost-qty').value)||0)*(Number(r.querySelector('.cost-unit').value)||0);r.querySelector('.cost-line').textContent=money(line);});
  if($('#batchCost'))$('#batchCost').textContent=money(batch);
  if($('#unitCost'))$('#unitCost').textContent=money(unit);
  if($('#suggestPrice'))$('#suggestPrice').textContent=money(price);
  if($('#grossProfit'))$('#grossProfit').textContent=money(profit);
}
function readCostForm(){
  return {
    name:($('#costRecipeName')?.value||'').trim(),
    ingredients:[...document.querySelectorAll('.ingredient-row')].map(r=>({
      name:r.querySelector('.cost-name').value.trim(),
      qty:Number(r.querySelector('.cost-qty').value)||0,
      unitCost:Number(r.querySelector('.cost-unit').value)||0
    })).filter(x=>x.name),
    servings:Number($('#costServings')?.value)||1,
    packCost:Number($('#packCost')?.value)||0,
    otherCost:Number($('#otherCost')?.value)||0,
    targetFoodCost:Number($('#targetFoodCost')?.value)||30
  };
}
function applyCostRecipe(recipe){
  if(!recipe)return;
  $('#costRecipeName').value=recipe.name||'';
  $('#ingredientRows').innerHTML=(recipe.ingredients||[]).map((x,i)=>costIngredientRow(x.name,x.qty,x.unitCost,i)).join('');
  $('#costServings').value=recipe.servings||1;
  $('#packCost').value=recipe.packCost||0;
  $('#otherCost').value=recipe.otherCost||0;
  $('#targetFoodCost').value=recipe.targetFoodCost||30;
  calculateCost();
}
async function saveCostRecipe(){
  const recipe=readCostForm();
  if(!recipe.name)return toast('กรุณาตั้งชื่อสูตรก่อนบันทึก');
  if(!recipe.ingredients.length)return toast('กรุณาเพิ่มวัตถุดิบอย่างน้อย 1 รายการ');
  try{
    const id=$('#savedCostRecipe')?.value||'';
    const result=await api('saveCostRecipe',{...recipe,id:id||undefined,branchId:state.branch});
    await load({silent:true});
    const select=$('#savedCostRecipe');
    if(select){select.innerHTML='<option value="">เลือกสูตรที่บันทึกไว้</option>'+(state.data.costRecipes||[]).map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');select.value=result.id;}
    toast('บันทึกสูตรลง Google Sheets แล้ว');
  }catch(e){toast('บันทึกสูตรไม่สำเร็จ: '+e.message);}
}
async function loadCostRecipe(){
  const id=$('#savedCostRecipe')?.value;
  if(!id)return toast('เลือกสูตรที่ต้องการเปิดก่อน');
  const recipe=(state.data.costRecipes||[]).find(r=>String(r.id)===String(id));
  if(recipe)applyCostRecipe(recipe);
  else toast('ไม่พบสูตรนี้ กรุณาซิงค์ข้อมูล');
}
async function uploadImage(file,purpose){
  state.uiBusy++;
  try {
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('กรุณาเลือกรูป JPG, PNG หรือ WEBP');
    if(file.size>12*1024*1024) throw new Error('ไฟล์ต้นฉบับต้องไม่เกิน 12 MB');

    // Resize locally before upload: menu photos need less bandwidth than camera originals.
    let source, width, height, bitmap=null, objectUrl=null;
    try {
      if('createImageBitmap' in window){
        bitmap=await createImageBitmap(file); source=bitmap; width=bitmap.width; height=bitmap.height;
      } else {
        objectUrl=URL.createObjectURL(file);
        const img=await new Promise((resolve,reject)=>{const el=new Image();el.onload=()=>resolve(el);el.onerror=()=>reject(new Error('เปิดรูปภาพไม่สำเร็จ'));el.src=objectUrl;});
        source=img;width=img.naturalWidth;height=img.naturalHeight;
      }
      const isQR=purpose==='promptPayQR', maxSide=isQR?1200:720;
      const scale=Math.min(1,maxSide/Math.max(width,height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
      const ctx=canvas.getContext('2d',{alpha:isQR});
      if(!isQR){ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);}
      ctx.drawImage(source,0,0,canvas.width,canvas.height);
      const mime=isQR?'image/png':'image/jpeg';
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,isQR?undefined:0.62));
      if(!blob)throw new Error('เตรียมรูปภาพไม่สำเร็จ');
      const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('แปลงรูปภาพไม่สำเร็จ'));reader.readAsDataURL(blob);});
      if(base64.length>3400000)throw new Error('รูปหลังย่อแล้วยังใหญ่เกินไป กรุณาเลือกรูปที่เล็กลง');
      const uploadId='IMG'+Date.now().toString(36)+Math.random().toString(36).slice(2,12);
      toast('กำลังส่งรูปภาพ ('+Math.max(1,Math.round(blob.size/1024))+' KB)…');
      await fetch(state.api,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action:'imageUploadDirect',payload:{uploadId,name:file.name,mimeType:blob.type,purpose,base64,sessionToken:state.sessionToken}})});
      // Poll more frequently; the image is already compressed before it reaches Apps Script.
      for(let i=0;i<60;i++){
        await new Promise(resolve=>setTimeout(resolve,400));
        const status=await api('imageUploadStatus',{uploadId});
        if(status.pending)continue;
        if(!status.ok)throw new Error(status.error||'อัปโหลดรูปไม่สำเร็จ');
        return status.url;
      }
      throw new Error('อัปโหลดใช้เวลานานเกินไป กรุณาลองอีกครั้ง');
    } finally {
      if(bitmap&&bitmap.close)bitmap.close();
      if(objectUrl)URL.revokeObjectURL(objectUrl);
    }
  } finally { state.uiBusy=Math.max(0,state.uiBusy-1); }
}
function customerOrderUrl(table){
 const url=new URL('customer.html',location.href);
 url.searchParams.set('api',state.api);url.searchParams.set('branch',state.branch);url.searchParams.set('table',table);
 return url.toString();
}
function qrImageUrl(table,size=220){
 return 'https://api.qrserver.com/v1/create-qr-code/?size='+size+'x'+size+'&margin=12&data='+encodeURIComponent(customerOrderUrl(table));
}
function renderSavedTableQRs(){
 const tables=state.data.tableQRs||[];
 if(!tables.length)return '<div class="muted qr-empty">ยังไม่มีโต๊ะที่บันทึกไว้ เพิ่มโต๊ะด้านบนได้เลย</div>';
 return tables.map(t=>`<article class="saved-qr-card" data-table-qr-card="${esc(t.id)}"><img src="${qrImageUrl(t.tableName,220)}" alt="QR ${esc(t.tableName)}" loading="lazy"><div class="saved-qr-info"><b>${esc(t.tableName)}</b><small>${esc(state.data.branches.find(b=>String(b.id)===String(t.branchId))?.name||'สาขาปัจจุบัน')}</small><input class="field" readonly value="${esc(customerOrderUrl(t.tableName))}"><div class="toolbar"><button class="btn secondary small" data-download-table-qr="${esc(t.id)}">ดาวน์โหลด PNG</button><button class="btn secondary small" data-copy-table-qr="${esc(t.id)}">คัดลอกลิงก์</button><button class="btn secondary small" data-rename-table-qr="${esc(t.id)}">เปลี่ยนชื่อ</button><button class="btn danger small" data-delete-table-qr="${esc(t.id)}">ลบ</button></div></div></article>`).join('');
}
async function refreshTableQRs(){
 await load({silent:true});
 const box=$('#savedTableQRs');if(box)box.innerHTML=renderSavedTableQRs();
 const count=$('.qr-list-head .muted');if(count)count.textContent=(state.data.tableQRs||[]).length+' โต๊ะ';
 wireTableQRCardActions();
}
async function downloadTableQR(table){
 const url=qrImageUrl(table.tableName,800);
 const filename='MELLOW-'+String(table.tableName).replace(/[^\wก-๙-]+/g,'_')+'.png';
 try{
  const response=await fetch(url,{mode:'cors'});
  if(!response.ok)throw new Error('ดาวน์โหลดรูป QR ไม่สำเร็จ');
  const blob=await response.blob();
  const objectUrl=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=objectUrl;a.download=filename;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(objectUrl),1500);
  toast('ดาวน์โหลด QR '+table.tableName+' แล้ว');
 }catch(e){
  // หากบริการ QR ไม่อนุญาต CORS ให้เปิดภาพแทน เพื่อให้บันทึกภาพจากเมนูแชร์/บันทึกรูปได้
  window.open(url,'_blank','noopener');
  toast('เปิดรูป QR แล้ว กดค้างที่รูปเพื่อบันทึกลงเครื่อง');
 }
}
function wireTableQRCardActions(){
 document.querySelectorAll('[data-download-table-qr]').forEach(b=>b.onclick=()=>{
  const t=(state.data.tableQRs||[]).find(x=>String(x.id)===b.dataset.downloadTableQr);if(t)downloadTableQR(t);
 });
 document.querySelectorAll('[data-copy-table-qr]').forEach(b=>b.onclick=async()=>{
  const t=(state.data.tableQRs||[]).find(x=>String(x.id)===b.dataset.copyTableQr);if(!t)return;
  try{await navigator.clipboard.writeText(customerOrderUrl(t.tableName));toast('คัดลอกลิงก์ '+t.tableName+' แล้ว');}catch(e){toast('อุปกรณ์ไม่อนุญาตให้คัดลอก');}
 });
 document.querySelectorAll('[data-rename-table-qr]').forEach(b=>b.onclick=async()=>{
  const t=(state.data.tableQRs||[]).find(x=>String(x.id)===b.dataset.renameTableQr);if(!t)return;
  const name=prompt('แก้ไขชื่อโต๊ะ',t.tableName);if(name===null)return;
  try{await api('renameTableQR',{id:t.id,branchId:state.branch,tableName:name});await refreshTableQRs();toast('แก้ไขชื่อโต๊ะแล้ว');}catch(e){toast(e.message);}
 });
 document.querySelectorAll('[data-delete-table-qr]').forEach(b=>b.onclick=async()=>{
  const t=(state.data.tableQRs||[]).find(x=>String(x.id)===b.dataset.deleteTableQr);if(!t)return;
  if(!confirm('ลบ '+t.tableName+' ออกจากรายการ QR?'))return;
  try{await api('deleteTableQR',{id:t.id,branchId:state.branch});await refreshTableQRs();toast('ลบโต๊ะแล้ว');}catch(e){toast(e.message);}
 });
}
function printAllTableQRs(){
 const tables=state.data.tableQRs||[];if(!tables.length)return toast('ยังไม่มี QR ที่บันทึกไว้');
 const cards=tables.map(t=>`<article><img src="${qrImageUrl(t.tableName,300)}"><h2>${esc(t.tableName)}</h2><p>${esc(state.data.settings.shopName||'MELLOW POS')}</p></article>`).join('');
 const w=window.open('','_blank');if(!w)return toast('กรุณาอนุญาตป๊อปอัปเพื่อพิมพ์ QR');
 w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>QR โต๊ะ</title><style>body{font-family:Arial,sans-serif;margin:12mm}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm}article{text-align:center;border:1px solid #ddd;border-radius:8px;padding:5mm;break-inside:avoid}img{width:100%;max-width:45mm}h2{font-size:18pt;margin:4px}p{font-size:10pt}@media print{button{display:none}}</style></head><body><div class="grid">${cards}</div><script>window.onload=()=>window.print()<\/script></body></html>`);
 w.document.close();
}
function settingsHTML(){const s=state.data.settings||{};return `<div class="panel"><h2>ตั้งค่าร้านและการชำระเงิน</h2><div class="notice">การแก้ไขข้อมูลจะบันทึกลง Google Sheets กลางของร้าน</div><div class="form-grid"><label>ชื่อร้าน<input id="shopName" value="${esc(s.shopName||'')}"></label><label>รูปแบบชำระเงิน<select id="paymentMode"><option value="manual" ${s.paymentMode==='manual'?'selected':''}>ตรวจสอบสลิปโดยพนักงาน</option><option value="none" ${s.paymentMode==='none'?'selected':''}>ไม่ต้องยืนยันชำระในระบบ</option></select></label><label>เลขพร้อมเพย์<input id="promptPayId" value="${esc(s.promptPayId||'')}" placeholder="เบอร์โทรหรือเลขบัตรประชาชน"></label><label>ชื่อบัญชี<input id="promptPayName" value="${esc(s.promptPayName||'')}"></label><label class="upload-field">รูป QR พร้อมเพย์<input id="promptPayQRFile" type="file" accept="image/jpeg,image/png,image/webp"><small>เลือกรูป QR จากอุปกรณ์ได้โดยตรง ไม่ต้องแปลงเป็นลิงก์</small><img id="promptPayQRPreview" class="upload-preview" src="${esc(s.promptPayQR||'')}" ${s.promptPayQR?'':'hidden'}><input id="promptPayQR" type="hidden" value="${esc(s.promptPayQR||'')}"></label><label>ข้อความท้ายใบเสร็จ<input id="receiptFooter" value="${esc(s.receiptFooter||'ขอบคุณที่ใช้บริการ')}"></label></div><button class="btn" id="saveSettings" style="margin-top:15px">บันทึกการตั้งค่า</button><hr style="border:0;border-top:1px solid var(--line);margin:22px 0"><h2>จัดการสาขา</h2><div class="toolbar"><input class="field" id="branchName" placeholder="ชื่อสาขาใหม่"><button class="btn" id="addBranch">เพิ่มสาขา</button></div><h2>เพิ่มพนักงาน</h2><div class="form-grid"><label>ชื่อพนักงาน<input id="staffName"></label><label>PIN 4–6 หลัก<input id="staffPin" maxlength="6"></label><label>ตำแหน่ง<select id="staffRole"><option value="cashier">แคชเชียร์</option><option value="kitchen">ครัว</option><option value="manager">ผู้จัดการ</option></select></label></div><button class="btn" id="addStaff" style="margin-top:12px">เพิ่มพนักงาน</button><hr style="border:0;border-top:1px solid var(--line);margin:22px 0"><h2>เสียงแจ้งเตือนและใบพิมพ์</h2><div class="toolbar"><button class="btn secondary" id="testOrderSound">ทดสอบเสียง</button><button class="btn secondary" id="toggleOrderSound">${localStorage.getItem('mellow_sound')==='off'?'เปิดเสียงแจ้งเตือน':'ปิดเสียงแจ้งเตือน'}</button><button class="btn secondary" id="enableNotifications">เปิดแจ้งเตือนแบบป๊อปอัป (ถ้ารองรับ)</button></div><p class="muted">เสียงแจ้งเตือนใช้เสียงในแอปเมื่อพบออเดอร์ใหม่ระหว่างเปิดหน้า POS/ครัวและซิงค์ข้อมูล ส่วนป๊อปอัปเป็นการแจ้งเตือนของเบราว์เซอร์ ซึ่ง iPhone/iPad หรือบางเบราว์เซอร์อาจไม่รองรับหรือจำเป็นต้องติดตั้งเว็บเป็นแอป ระบบนี้ไม่ส่งแจ้งเตือนเมื่อปิดเว็บ</p><hr style="border:0;border-top:1px solid var(--line);margin:22px 0"><h2>การเชื่อมต่อระบบ</h2><label class="api-setting-label">Apps Script Web App URL<input id="apiUrlSetting" value="${esc(state.api)}" placeholder="https://script.google.com/macros/s/.../exec"></label><div class="toolbar"><button class="btn secondary" id="saveApiUrl">บันทึก URL</button><button class="btn danger small" id="disconnect">ตัดการเชื่อมต่อ</button></div><p class="muted">บันทึกไว้ในอุปกรณ์นี้แล้ว ไม่ต้องกรอกใหม่เมื่อเปิดแอปครั้งถัดไป</p><hr style="border:0;border-top:1px solid var(--line);margin:22px 0"><h2>QR Code สำหรับลูกค้าสแกนสั่งอาหาร</h2><p class="muted">เพิ่มหลายโต๊ะพร้อมกัน บันทึกไว้ใน Google Sheets แยกตามสาขา และพิมพ์ QR ทั้งหมดได้ในครั้งเดียว</p>
<div class="qr-manager">
 <div class="qr-batch-box">
  <h3>เพิ่มหลายโต๊ะ</h3>
  <div class="toolbar"><input class="field" id="qrRangeFrom" type="number" min="1" max="500" value="1" aria-label="โต๊ะเริ่มต้น"><span>ถึง</span><input class="field" id="qrRangeTo" type="number" min="1" max="500" value="10" aria-label="โต๊ะสุดท้าย"><button class="btn secondary" id="makeQRRange">สร้างชื่อโต๊ะ</button></div>
  <label class="qr-names-label">หรือพิมพ์ชื่อโต๊ะเอง (หนึ่งชื่อต่อหนึ่งบรรทัด)<textarea id="qrTableNames" rows="4" placeholder="โต๊ะ 01&#10;โต๊ะ 02&#10;โต๊ะ 03&#10;หน้าร้าน"></textarea></label>
  <div class="toolbar"><button class="btn" id="saveManyQR">บันทึกโต๊ะทั้งหมด</button><button class="btn secondary" id="printAllQR">พิมพ์ QR ทั้งหมด</button><button class="btn secondary" id="downloadAllQR">ดาวน์โหลด QR ทั้งหมด</button></div>
 </div>
 <div class="qr-list-head"><h3>โต๊ะที่บันทึกไว้</h3><span class="muted">${(state.data.tableQRs||[]).length} โต๊ะ</span></div>
 <div id="savedTableQRs" class="saved-table-qrs">${renderSavedTableQRs()}</div>
</div></div>`;}
function wire(){
 $('#saleChannel')?.addEventListener('change',e=>{state.saleChannel=e.target.value;});
 $('#saleTable')?.addEventListener('input',e=>{state.saleTable=e.target.value;});

  $('#testOrderSound')?.addEventListener('click',()=>{playNewOrderSound();toast('ทดสอบเสียงแจ้งเตือน');});
  $('#toggleOrderSound')?.addEventListener('click',()=>{const off=localStorage.getItem('mellow_sound')!=='off';localStorage.setItem('mellow_sound',off?'off':'on');render();toast(off?'ปิดเสียงแจ้งเตือนแล้ว':'เปิดเสียงแจ้งเตือนแล้ว');});
  $('#enableNotifications')?.addEventListener('click',async()=>{
    if(!('Notification'in window)){toast('อุปกรณ์/เบราว์เซอร์นี้ไม่รองรับป๊อปอัปแจ้งเตือน แต่เสียงในแอปยังใช้งานได้');return;}
    try{const permission=await Notification.requestPermission();toast(permission==='granted'?'อนุญาตป๊อปอัปแจ้งเตือนแล้ว':permission==='denied'?'การแจ้งเตือนถูกปิดในตั้งค่าเบราว์เซอร์':'ยังไม่ได้อนุญาตป๊อปอัปแจ้งเตือน');}
    catch(e){toast('เปิดป๊อปอัปไม่ได้ในอุปกรณ์นี้ แต่เสียงแจ้งเตือนในแอปยังใช้ได้');}
  });
  document.querySelectorAll('[data-print-order]').forEach(b=>b.onclick=()=>printOrder(b.dataset.printOrder,'receipt'));
  document.querySelectorAll('[data-print-kitchen]').forEach(b=>b.onclick=()=>printOrder(b.dataset.printKitchen,'kitchen'));
  $('#kitchenRefresh')?.addEventListener('click',()=>load());
  $('#makeQRRange')?.addEventListener('click',()=>{
    const from=Math.max(1,Number($('#qrRangeFrom').value)||1),to=Math.max(1,Number($('#qrRangeTo').value)||1);
    if(to<from||to-from>99)return toast('ช่วงโต๊ะไม่ถูกต้อง (เพิ่มได้ครั้งละไม่เกิน 100 โต๊ะ)');
    const names=Array.from({length:to-from+1},(_,i)=>'โต๊ะ '+String(from+i).padStart(2,'0'));
    $('#qrTableNames').value=names.join('\n');
  });
  $('#saveManyQR')?.addEventListener('click',async()=>{
    const names=[...new Set(($('#qrTableNames').value||'').split(/\n|,/).map(x=>x.trim()).filter(Boolean))];
    if(!names.length)return toast('กรุณาสร้างหรือพิมพ์ชื่อโต๊ะก่อน');
    try{
      const r=await api('saveTableQRs',{branchId:state.branch,names});
      await refreshTableQRs();
      $('#qrTableNames').value='';
      toast('บันทึก '+r.added.length+' โต๊ะ'+(r.skipped.length?' · ข้ามชื่อซ้ำ '+r.skipped.length+' โต๊ะ':''));
    }catch(e){toast('บันทึกโต๊ะไม่สำเร็จ: '+e.message);}
  });
  $('#printAllQR')?.addEventListener('click',printAllTableQRs);
  $('#downloadAllQR')?.addEventListener('click',async()=>{
    const tables=state.data.tableQRs||[];if(!tables.length)return toast('ยังไม่มี QR ที่บันทึกไว้');
    if(!confirm('ดาวน์โหลดรูป QR จำนวน '+tables.length+' รูปหรือไม่?'))return;
    for(const t of tables){await downloadTableQR(t);await new Promise(r=>setTimeout(r,350));}
  });
  wireTableQRCardActions();

  $('#addIngredient')?.addEventListener('click',()=>{ $('#ingredientRows').insertAdjacentHTML('beforeend',costIngredientRow());calculateCost(); });
  $('#saveCostRecipe')?.addEventListener('click',saveCostRecipe);
  $('#loadCostRecipe')?.addEventListener('click',loadCostRecipe);
  $('#ingredientRows')?.addEventListener('input',calculateCost);
  $('#ingredientRows')?.addEventListener('click',e=>{if(e.target.classList.contains('remove-ingredient')){e.target.closest('tr').remove();calculateCost();}});
  ['costServings','targetFoodCost','packCost','otherCost'].forEach(id=>$('#'+id)?.addEventListener('input',calculateCost));
  if(state.page==='costing')calculateCost();
  document.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{state.category=b.dataset.cat;render();});$('#search')?.addEventListener('input',e=>{state.search=e.target.value;const grid=$('.grid.products');if(grid){grid.innerHTML=productGridHTML();grid.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>addProductToCart(state.data.products.find(x=>x.id===b.dataset.add)));}});document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>addProductToCart(state.data.products.find(x=>x.id===b.dataset.add)));document.querySelectorAll('[data-inc]').forEach(b=>b.onclick=()=>{state.cart[+b.dataset.inc].qty++;render();publishCustomerDisplay();});document.querySelectorAll('[data-remove-cart]').forEach(b=>b.onclick=()=>{state.cart.splice(Number(b.dataset.removeCart),1);render();publishCustomerDisplay();});
 document.querySelectorAll('[data-edit-order]').forEach(b=>b.onclick=()=>editExistingOrder(b.dataset.editOrder));
 document.querySelectorAll('[data-resume-order]').forEach(b=>b.onclick=async()=>{try{await api('orderStatus',{id:b.dataset.resumeOrder,status:'รอรับออเดอร์'});await load();toast('เรียกบิลแล้ว ส่งเข้าครัวเรียบร้อย');}catch(e){toast(e.message);}});
 document.querySelectorAll('[data-cancel-order]').forEach(b=>b.onclick=async()=>{
  const id=b.dataset.cancelOrder;if(!confirm('ยืนยันยกเลิกออเดอร์นี้? ระบบจะคืนสต็อกสินค้า'))return;
  const order=(state.data.orders||[]).find(o=>String(o.id)===String(id));if(!order)return;
  const previous=order.status;order.status='ยกเลิก';order.cancelReason='ยกเลิกโดยพนักงาน';render();toast('กำลังยกเลิกออเดอร์…');
  try{await api('cancelOrder',{id,branchId:state.branch,reason:'ยกเลิกโดยพนักงาน'});toast('ยกเลิกออเดอร์และคืนสต็อกแล้ว');load({silent:true});}
  catch(e){order.status=previous;delete order.cancelReason;render();toast('ยกเลิกไม่สำเร็จ: '+e.message);}
 });
 document.querySelectorAll('[data-delete-order]').forEach(b=>b.onclick=async()=>{
  const id=b.dataset.deleteOrder;if(!confirm('ยืนยันลบออเดอร์นี้ออกจากรายการปกติ? ระบบจะคืนสต็อกหากยังไม่ได้ยกเลิก และเก็บประวัติไว้ใน Google Sheets'))return;
  const before=state.data.orders||[];const order=before.find(o=>String(o.id)===String(id));if(!order)return;
  state.data.orders=before.filter(o=>String(o.id)!==String(id));render();toast('กำลังลบออเดอร์…');
  try{await api('deleteOrder',{id,branchId:state.branch});toast('ลบออเดอร์ออกจากรายการแล้ว');load({silent:true});}
  catch(e){state.data.orders=before;render();toast('ลบไม่สำเร็จ: '+e.message);}
 });
 document.querySelectorAll('[data-move-table]').forEach(b=>b.onclick=async()=>{const id=b.dataset.moveTable;const name=prompt('ย้ายไปโต๊ะใด?');if(!name)return;try{await api('moveOrderTable',{id,tableName:name});await load();toast('ย้ายโต๊ะแล้ว');}catch(e){toast(e.message);}});
 document.querySelectorAll('[data-dec]').forEach(b=>b.onclick=()=>{let i=+b.dataset.dec;state.cart[i].qty--;if(!state.cart[i].qty)state.cart.splice(i,1);render();publishCustomerDisplay();});$('#checkout')?.addEventListener('click',()=>checkout(false));$('#holdOrder')?.addEventListener('click',()=>checkout(true));$('#newOrder')?.addEventListener('click',()=>{state.cart=[];state.editingOrderId='';state.saleTable='';render();publishCustomerDisplay();});
 $('#showHeldBills')?.addEventListener('click',()=>{state.page='orders';render();});$('#scanBarcode')?.addEventListener('click',openBarcodeScanner);$('#openCustomerDisplay')?.addEventListener('click',openCustomerDisplay);document.querySelectorAll('[data-next]').forEach(b=>b.onclick=()=>nextStatus(b.dataset.next));document.querySelectorAll('[data-paid]').forEach(b=>b.onclick=()=>verify(b.dataset.paid));document.querySelectorAll('[data-slip]').forEach(b=>b.onclick=()=>attachSlip(b.dataset.slip));$('#addProduct')?.addEventListener('click',()=>productModal());$('#manageOptionSets')?.addEventListener('click',optionSetsModal);$('#manageCategories')?.addEventListener('click',categoriesModal);document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>productModal(state.data.products.find(p=>p.id===b.dataset.edit)));document.querySelectorAll('[data-del]').forEach(b=>b.onclick=async()=>{if(confirm('ยืนยันลบสินค้า?')){await withBusy(b,async()=>{try{await api('deleteProduct',{id:b.dataset.del});toast('ลบสินค้าแล้ว');load({silent:true});}catch(e){toast(e.message);}},'กำลังลบ…');}});$('#promptPayQRFile')?.addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const url=await uploadImage(file,'promptPayQR');const qrField=$('#promptPayQR'),preview=$('#promptPayQRPreview');if(!qrField||!preview){toast('อัปโหลด QR สำเร็จแล้ว กรุณาเปิดหน้าตั้งค่าอีกครั้ง');return;}qrField.value=url;preview.src=url;preview.hidden=false;toast('อัปโหลด QR พร้อมเพย์แล้ว');}catch(err){toast(err.message);}});$('#saveSettings')?.addEventListener('click',saveSettings);$('#addBranch')?.addEventListener('click',addBranch);$('#addStaff')?.addEventListener('click',addStaff);$('#saveApiUrl')?.addEventListener('click',saveApiUrl);
  $('#disconnect')?.addEventListener('click',()=>{if(!confirm('ต้องการลบ URL ที่บันทึกไว้ในอุปกรณ์นี้หรือไม่?'))return;localStorage.removeItem('mellow_api');state.api='';state.hasLoaded=false;renderSetup();});
}
function playNewOrderSound(){
  try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;const ctx=new C();[880,1175,1480].forEach((hz,i)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.type='sine';osc.frequency.value=hz;gain.gain.setValueAtTime(.0001,ctx.currentTime+i*.16);gain.gain.exponentialRampToValueAtTime(.16,ctx.currentTime+i*.16+.025);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+i*.16+.19);osc.connect(gain);gain.connect(ctx.destination);osc.start(ctx.currentTime+i*.16);osc.stop(ctx.currentTime+i*.16+.2);});setTimeout(()=>ctx.close(),900);}catch(e){}
}
function printOrder(id,kind='receipt'){
  const o=(state.data.orders||[]).find(x=>String(x.id)===String(id));if(!o)return toast('ไม่พบออเดอร์');
  const items=(state.data.orderItems||[]).filter(x=>String(x.orderId)===String(id));
  const kitchen=kind==='kitchen';
  const rows=items.map(x=>`<tr><td>${Number(x.qty)} × ${esc(x.name)}${x.options?.length?'<small>'+x.options.map(z=>esc(z.name)).join(', ')+'</small>':''}${x.note?'<small>หมายเหตุ: '+esc(x.note)+'</small>':''}</td>${kitchen?'':'<td class="r">'+money(Number(x.price)*Number(x.qty))+'</td>'}</tr>`).join('');
  const w=window.open('','_blank','width=420,height=720');if(!w)return toast('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาตป๊อปอัป');
  w.document.write(`<!doctype html><html lang="th"><meta charset="utf-8"><title>${kitchen?'ใบครัว':'ใบเสร็จ'} ${esc(o.orderNo)}</title><style>body{font:14px system-ui,sans-serif;width:300px;margin:18px auto;color:#111}h2,p{margin:5px 0;text-align:center}hr{border:0;border-top:1px dashed #777;margin:12px 0}table{width:100%;border-collapse:collapse}td{padding:5px 0;vertical-align:top}.r{text-align:right;white-space:nowrap}small{display:block;color:#444}.total{font-weight:bold;font-size:18px;text-align:right;margin-top:12px}.note{border:1px solid #aaa;padding:8px;margin-top:10px}@media print{body{width:auto;margin:0}@page{size:80mm auto;margin:4mm}}</style><body><h2>${esc(state.data.settings?.shopName||'MELLOW POS')}</h2><p>${kitchen?'ใบรายการสำหรับห้องครัว':'ใบเสร็จรับเงิน'}</p><hr><b>เลขที่: ${esc(o.orderNo)}</b><br>เวลา: ${new Date(o.createdAt).toLocaleString('th-TH')}<br>ช่องทาง: ${esc(o.channel||'')}<br>${o.tableName?'โต๊ะ: '+esc(o.tableName):''}<hr><table>${rows}</table>${kitchen?'':`<hr><div class="total">รวม ${money(o.total)}</div><p>${esc(state.data.settings?.receiptFooter||'ขอบคุณที่ใช้บริการ')}</p>`}${o.note?`<div class="note">หมายเหตุ: ${esc(o.note)}</div>`:''}<script>window.onload=()=>{window.print();};<\/script></body></html>`);w.document.close();
}
function saveApiUrl(){
  const url=($('#apiUrlSetting')?.value||'').trim().replace(/\/$/,'');
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[^\s]+\/exec$/.test(url))return toast('URL ไม่ถูกต้อง ต้องเป็น Web App URL ที่ลงท้ายด้วย /exec');
  state.api=url;localStorage.setItem('mellow_api',url);state.hasLoaded=false;toast('บันทึก URL แล้ว กำลังเชื่อมต่อ');load();
}
function deviceSetupModal(){
 const base=new URL(location.href);base.search='';base.hash='';
 const modes=[['cashier','เครื่องรับออเดอร์'],['kitchen','จอครัว'],['manager','เครื่องผู้จัดการ']];
 const sharedKey=getDisplayKey();
 const rows=modes.map(([mode,label])=>{const u=new URL(base);u.searchParams.set('mode',mode);u.searchParams.set('displayKey',sharedKey);return `<div class="option-set-row"><div><b>${label}</b><small>${u.toString()}</small></div><button class="btn secondary small" data-device-copy="${mode}">คัดลอกลิงก์</button></div>`}).join('');
 const customer=new URL('customer-display.html',base);customer.searchParams.set('branch',state.branch);customer.searchParams.set('displayKey',getDisplayKey());customer.searchParams.set('api',state.api);
 $('#app').insertAdjacentHTML('beforeend',`<div class="modal-back" id="deviceModal"><div class="modal modal-large"><h2>เชื่อมต่ออุปกรณ์</h2><p class="muted">ใช้ลิงก์ตามหน้าที่ เปิดบนอุปกรณ์แต่ละเครื่อง และเข้าสู่ระบบด้วย PIN พนักงานของสาขาเดียวกัน</p><div class="notice">รหัสอุปกรณ์นี้: ${esc(deviceId)} · สาขา ${esc(state.branch)}</div>${rows}<div class="option-set-row"><div><b>จอฝั่งลูกค้า</b><small>เชื่อมกับเครื่องรับออเดอร์เครื่องนี้</small></div><button class="btn secondary small" id="copyCustomerLink">คัดลอกลิงก์</button></div><div class="modal-actions"><button class="btn secondary" id="deviceClose">ปิด</button></div></div></div>`);
 $('#deviceClose').onclick=()=>$('#deviceModal').remove();
 document.querySelectorAll('[data-device-copy]').forEach(b=>b.onclick=()=>{const u=new URL(base);u.searchParams.set('mode',b.dataset.deviceCopy);u.searchParams.set('displayKey',sharedKey);copyDeviceLink(u.toString());});
 $('#copyCustomerLink').onclick=()=>copyDeviceLink(customer.toString());
}
function copyDeviceLink(url){if(navigator.clipboard?.writeText)navigator.clipboard.writeText(url).then(()=>toast('คัดลอกลิงก์แล้ว')).catch(()=>prompt('คัดลอกลิงก์นี้',url));else prompt('คัดลอกลิงก์นี้',url);}

let displayPushTimer=null;
function getDisplayKey(){
 // ใช้ display key เดียวกันทุกอุปกรณ์ในสาขาเดียวกัน
 // รุ่นก่อนสร้าง key แบบสุ่มแยกอุปกรณ์ ทำให้เครื่องขายกับจอลูกค้าอ่านคนละช่อง
 const branch=String(state.branch||'BR001').replace(/[^A-Za-z0-9_-]/g,'').slice(0,40)||'BR001';
 const k='MELLOWDISPLAY_'+branch;
 try{localStorage.setItem('mellow_display_key_'+branch,k);}catch(_){}
 return k;
}
function publishCustomerDisplay(){
 const payload={shopName:state.data.settings?.shopName||'MELLOW POS',
 items:state.cart.map(x=>({name:x.name,qty:x.qty,price:x.price,options:x.options||[]})),
 total:state.cart.reduce((s,x)=>s+x.price*x.qty,0),qr:state.data.settings?.promptPayQR||'',updatedAt:Date.now()};
 try{localStorage.setItem('mellow_customer_display',JSON.stringify(payload));}catch(e){}
 try{if('BroadcastChannel'in window){const ch=new BroadcastChannel('mellow-customer-display');ch.postMessage(payload);ch.close();}}catch(e){}
 clearTimeout(displayPushTimer);
 if(state.api&&state.sessionToken) displayPushTimer=setTimeout(()=>api('displayUpdate',{displayKey:getDisplayKey(),branchId:state.branch,...payload}).catch(()=>{}),60);
}
function openCustomerDisplay(){
 const u=new URL('customer-display.html',location.href);u.searchParams.set('branch',state.branch);u.searchParams.set('displayKey',getDisplayKey());u.searchParams.set('api',state.api);
 const w=window.open(u.toString(),'mellowCustomerDisplay','width=1000,height=720');
 if(!w)toast('กรุณาอนุญาตป๊อปอัปเพื่อเปิดจอลูกค้า');
}
function findProductByBarcode(code){
 const clean=String(code||'').trim();
 return state.data.products.find(p=>String(p.barcode||'').trim()===clean);
}
function handleScannedBarcode(code){
 const p=findProductByBarcode(code);
 if(!p){toast('ไม่พบสินค้าบาร์โค้ด '+code+' กรุณาตรวจว่าบันทึกบาร์โค้ดไว้ในสินค้าแล้ว');return;}
 $('#barcodeModal')?.remove();
 addProductToCart(p);
 toast('เพิ่ม '+p.name+' แล้ว');
}
async function openBarcodeScanner(){
 if($('#barcodeModal'))return;
 $('#app').insertAdjacentHTML('beforeend',`<div class="modal-back" id="barcodeModal"><div class="modal modal-large"><h2>สแกนบาร์โค้ดสินค้า</h2><p class="muted">ใช้กล้องหลังของ iPad/มือถือ หรือกรอกเลขบาร์โค้ดเอง</p><video id="barcodeVideo" playsinline muted class="barcode-video"></video><div id="barcodeStatus" class="notice">กำลังเตรียมกล้อง…</div><div class="toolbar"><input id="barcodeManual" class="field" inputmode="numeric" placeholder="กรอกหรือพิมพ์เลขบาร์โค้ด"><button class="btn" id="barcodeSubmit">ค้นหาสินค้า</button></div><div class="modal-actions"><button class="btn secondary" id="barcodeClose">ปิด</button></div></div></div>`);
 let stream=null,raf=0,active=true;
 const close=()=>{active=false;if(raf)cancelAnimationFrame(raf);try{window.__mellowBarcodeControls?.stop();window.__mellowBarcodeControls=null;}catch(e){}if(stream)stream.getTracks().forEach(t=>t.stop());$('#barcodeModal')?.remove();};
 $('#barcodeClose').onclick=close;
 $('#barcodeSubmit').onclick=()=>{const code=$('#barcodeManual').value.trim();if(code)handleScannedBarcode(code);else toast('กรุณากรอกบาร์โค้ด');};
 $('#barcodeManual').addEventListener('keydown',e=>{if(e.key==='Enter')$('#barcodeSubmit').click();});
 if(!navigator.mediaDevices?.getUserMedia){$('#barcodeStatus').textContent='อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง กรุณากรอกเลขบาร์โค้ดเอง';return;}
 try{
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
  const video=$('#barcodeVideo');video.srcObject=stream;await video.play();
  if('BarcodeDetector'in window){
   const supported=await BarcodeDetector.getSupportedFormats();
   const wanted=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','codabar'];
   const formats=wanted.filter(x=>supported.includes(x));
   const detector=new BarcodeDetector({formats});
   $('#barcodeStatus').textContent='เปิดกล้องแล้ว · รองรับ '+formats.join(', ');
   const scan=async()=>{if(!active)return;try{if(video.readyState>=2){const codes=await detector.detect(video);if(codes.length&&codes[0].rawValue){handleScannedBarcode(codes[0].rawValue);close();return;}}}catch(e){}raf=requestAnimationFrame(scan);};scan();
  }else{
   $('#barcodeStatus').textContent='กำลังโหลดตัวอ่านบาร์โค้ดสำหรับเบราว์เซอร์นี้…';
   if(!window.ZXingBrowser){await new Promise((resolve,reject)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/umd/index.min.js';sc.onload=resolve;sc.onerror=()=>reject(new Error('โหลดตัวอ่านบาร์โค้ดไม่สำเร็จ'));document.head.appendChild(sc);});}
   if(!window.ZXingBrowser?.BrowserMultiFormatReader)throw new Error('เบราว์เซอร์ไม่รองรับตัวอ่านบาร์โค้ด');
   const reader=new ZXingBrowser.BrowserMultiFormatReader();
   $('#barcodeStatus').textContent='เปิดกล้องแล้ว · กำลังค้นหาบาร์โค้ด';
   const controls=await reader.decodeFromVideoElement(video,(result)=>{if(result&&active){handleScannedBarcode(result.getText());close();}});
   window.__mellowBarcodeControls=controls;
  }
 }catch(e){$('#barcodeStatus').textContent='เปิดกล้องไม่ได้: '+(e.message||'กรุณาอนุญาตใช้กล้อง และเปิดเว็บผ่าน HTTPS')+' · สามารถกรอกเลขบาร์โค้ดเองได้';}
}
function addProductToCart(p) {
  if(!p) return;
  const ids=parseOptions(p.options).map(String);
  const sets=(state.data.optionSets||[]).filter(s=>ids.includes(String(s.id)));
  if(!sets.length) return addConfiguredCartItem(p,[]);
  const groups=sets.map(s=>{
    const opts=s.items||[];
    const control=s.type==='multiple'?'checkbox':'radio';
    return `<section class="customer-option-group"><div class="option-group-title">${esc(s.name)} ${s.required?'<em>จำเป็น</em>':'<small>ไม่บังคับ</small>'}</div>${opts.map((it,i)=>`<label class="customer-option"><input type="${control}" name="pick_${esc(s.id)}" value="${i}" ${s.required&&s.type!=='multiple'&&i===0?'checked':''}><span>${esc(it.name)}</span><b>${Number(it.price)>0?'+'+money(it.price):'ไม่เพิ่มราคา'}</b></label>`).join('')}</section>`;
  }).join('');
  $('#app').insertAdjacentHTML('beforeend',`<div class="modal-back" id="chooseOptions"><div class="modal modal-large"><h2>${esc(p.name)}</h2><p class="muted">ราคาเริ่มต้น ${money(p.price)} · เลือกตัวเลือกเพิ่มเติม</p>${groups}<div class="modal-actions"><button class="btn secondary" id="cancelChoices">ยกเลิก</button><button class="btn" id="confirmChoices">เพิ่มลงรายการ</button></div></div></div>`);
  $('#cancelChoices').onclick=()=>$('#chooseOptions').remove();
  $('#confirmChoices').onclick=()=>{
    const chosen=[];
    for(const s of sets){
      const selected=[...document.querySelectorAll(`[name="pick_${CSS.escape(String(s.id))}"]:checked`)];
      if((s.required&&selected.length===0)||selected.length<(Number(s.minSelect)||0)){toast('กรุณาเลือก '+s.name+' อย่างน้อย '+(Number(s.minSelect)||1)+' รายการ');return;}
      if(s.type==='single'&&selected.length>1){toast('เลือกได้เพียงหนึ่งรายการใน '+s.name);return;}
      const max=Number(s.maxSelect)||1;
      if(s.type==='multiple'&&selected.length>max){toast('เลือก '+s.name+' ได้ไม่เกิน '+max+' รายการ');return;}
      selected.forEach(el=>{
        const item=s.items[Number(el.value)];
        if(item) chosen.push({setId:s.id,setName:s.name,name:item.name,price:Number(item.price)||0});
      });
    }
    $('#chooseOptions').remove();
    addConfiguredCartItem(p,chosen);
  };
}
function addConfiguredCartItem(p,chosen) {
  const extra=chosen.reduce((sum,o)=>sum+Number(o.price||0),0);
  const unit=Number(p.price)+extra;
  const signature=JSON.stringify(chosen);
  const existing=state.cart.find(x=>x.productId===p.id&&JSON.stringify(x.options||[])===signature);
  if(existing) existing.qty++;
  else state.cart.push({productId:p.id,name:p.name,basePrice:Number(p.price),price:unit,qty:1,options:chosen});
  render();
}
function editExistingOrder(id){
 const order=state.data.orders.find(o=>String(o.id)===String(id));if(!order)return toast('ไม่พบออเดอร์');
 const lines=(state.data.orderItems||[]).filter(x=>String(x.orderId)===String(id));
 if(!lines.length)return toast('ไม่พบรายการสินค้าในออเดอร์');
 state.editingOrderId=id;state.saleChannel=order.channel||'ทานที่ร้าน';state.saleTable=order.tableName||'';
 state.cart=lines.map(x=>({productId:x.productId,name:x.name,price:Number(x.price),qty:Number(x.qty),note:x.note||'',options:parseOptions(x.options)}));
 state.page='pos';render();toast('แก้ไขรายการได้ เพิ่มเมนูหรือลดจำนวน แล้วกดบันทึก');
}
async function checkout(hold=false){
 const total=state.cart.reduce((s,x)=>s+x.price*x.qty,0),mode=state.data.settings.paymentMode||'manual';
 if(!state.cart.length)return toast('กรุณาเลือกสินค้าก่อน');
 const channel=state.saleChannel||$('#saleChannel')?.value||'ทานที่ร้าน';
 let tableName=(state.saleTable||$('#saleTable')?.value||'').trim();
 if(channel==='ทานที่ร้าน'&&!tableName)tableName='โต๊ะไม่ระบุ';
 if(!hold&&!confirm(`${channel} · ${tableName} · ยอด ${money(total)} ยืนยันหรือไม่?`))return;
 try{
  let r;
  if(state.editingOrderId){
   r=await api('updateOrderItems',{id:state.editingOrderId,items:state.cart});
   state.editingOrderId='';state.cart=[];state.saleTable='';publishCustomerDisplay();await load();toast('บันทึกรายการเพิ่มเติม/แก้ไขออเดอร์แล้ว');
  }else{
   r=await api('saveOrder',{branchId:state.branch,channel,tableName,items:state.cart,paymentMode:mode,createdBy:state.user,hold});
   state.cart=[];state.saleTable='';publishCustomerDisplay();render();
   // The order is already saved by the server; refresh the full dashboard in background.
   load({silent:true});
   if(hold)toast(`พักบิล ${r.orderNo} แล้ว`);
   else if(mode==='manual')openPaymentModal(r);
   else toast(`สร้างออเดอร์ ${r.orderNo} แล้ว`);
  }
 }catch(e){toast(e.message);}
}
function openPaymentModal(order){
  const s=state.data.settings||{};
  $('#app').insertAdjacentHTML('beforeend',`<div class=\"modal-back\" id=\"paymentModal\"><div class=\"modal modal-large payment-modal\"><h2>รับชำระเงิน · ออเดอร์ ${esc(order.orderNo)}</h2><div class="notice">บันทึกออเดอร์แล้ว รายการถูกส่งเข้าคิวครัวแล้ว หน้านี้เป็นขั้นตอนรับชำระเงิน สามารถปิดเพื่อกลับไปหน้าขายได้</div><div class=\"payment-total\"><span>ยอดที่ต้องชำระ</span><strong>${money(order.total)}</strong></div>${s.promptPayQR?`<div class=\"payment-qr-wrap\"><img src=\"${esc(s.promptPayQR)}\" alt=\"QR พร้อมเพย์\"><p>สแกน QR เพื่อชำระเงิน</p></div>`:'<div class=\"notice\">ยังไม่ได้ตั้งค่ารูป QR พร้อมเพย์ กรุณาไปที่ตั้งค่าเพื่อเพิ่มรูป QR</div>'}<p class=\"muted\">พร้อมเพย์: ${esc(s.promptPayId||'ยังไม่ได้ระบุ')} · ชื่อบัญชี: ${esc(s.promptPayName||'')}</p><label class=\"upload-field\">แนบสลิปการโอน<input id=\"paymentSlipFile\" type=\"file\" accept=\"image/jpeg,image/png,image/webp\"><small>เลือกรูปสลิปจากอุปกรณ์ ระบบจะส่งให้พนักงานตรวจสอบ</small><img id=\"paymentSlipPreview\" class=\"upload-preview\" hidden></label><div class=\"modal-actions\"><button class=\"btn secondary\" id=\"closePayment\">ปิด</button><button class=\"btn\" id=\"submitPaymentSlip\" disabled>ส่งสลิปให้ตรวจสอบ</button></div></div></div>`);
  $('#closePayment').onclick=()=>$('#paymentModal').remove();
  $('#paymentSlipFile').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;const preview=$('#paymentSlipPreview');preview.src=URL.createObjectURL(f);preview.hidden=false;$('#submitPaymentSlip').disabled=false;};
  $('#submitPaymentSlip').onclick=async()=>{
    const f=$('#paymentSlipFile').files?.[0];if(!f)return toast('กรุณาเลือกรูปสลิป');
    const btn=$('#submitPaymentSlip');btn.disabled=true;btn.textContent='กำลังอัปโหลด…';
    try{const url=await uploadImage(f,'paymentSlip');await api('submitPaymentSlip',{orderId:order.id,slipUrl:url});$('#paymentModal').remove();await load();toast('ส่งสลิปแล้ว รอพนักงานตรวจสอบ');}
    catch(err){btn.disabled=false;btn.textContent='ส่งสลิปให้ตรวจสอบ';toast(err.message);}
  };
}
async function attachSlip(orderId){
  const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';
  input.onchange=async()=>{const f=input.files?.[0];if(!f)return;try{toast('กำลังอัปโหลดสลิป…');const url=await uploadImage(f,'paymentSlip');await api('submitPaymentSlip',{orderId,slipUrl:url});await load();toast('แนบสลิปแล้ว รอตรวจสอบ');}catch(e){toast(e.message);}};input.click();
}
async function nextStatus(id){const o=state.data.orders.find(x=>x.id===id);const n={'รอรับออเดอร์':'กำลังทำ','กำลังทำ':'เสร็จแล้ว','เสร็จแล้ว':'ส่งมอบ'}[o?.status]||'กำลังทำ';if(!o)return;const prev=o.status;o.status=n;render();try{await api('orderStatus',{id,status:n});toast('อัปเดตสถานะแล้ว');load({silent:true});}catch(e){o.status=prev;render();toast(e.message);}}
async function verify(id){try{await api('verifyPayment',{orderId:id,verifiedBy:state.user});await load();toast('ยืนยันการชำระเงินแล้ว');}catch(e){toast(e.message);}}
function parseOptions(v){try{return Array.isArray(v)?v:JSON.parse(v||'[]')}catch(e){return[];}}
function productModal(p={}) {
  const selected=parseOptions(p.options).map(String), sets=state.data.optionSets||[];
  $('#app').insertAdjacentHTML('beforeend',`<div class="modal-back" id="modal"><div class="modal modal-large"><h2>${p.id?'แก้ไขสินค้า':'เพิ่มสินค้า'}</h2><div class="form-grid">
    <label>ชื่อสินค้า<input id="fName" value="${esc(p.name||'')}"></label>
    <label>หมวดหมู่<select id="fCat">${(state.data.categories||[]).map(c=>`<option value="${esc(c.name)}" ${String(p.category||'กาแฟ')===String(c.name)?'selected':''}>${esc(c.name)}</option>`).join('')}${!(state.data.categories||[]).some(c=>c.name===String(p.category||'กาแฟ'))?`<option selected value="${esc(p.category||'กาแฟ')}">${esc(p.category||'กาแฟ')}</option>`:''}</select><small>เลือกหมวดหมู่ที่สร้างไว้ หรือจัดการหมวดหมู่จากหน้าเมนูสินค้า</small></label>
    <label>ราคาขาย (บาท)<input id="fPrice" type="number" min="0" step="0.01" value="${p.price??0}"></label>
    <label>ต้นทุน (บาท)<input id="fCost" type="number" min="0" step="0.01" value="${p.cost??0}"></label>
    <label>สต็อกเริ่มต้น / คงเหลือ<input id="fStock" type="number" min="0" step="1" value="${p.stock??100}"></label><label>บาร์โค้ดสินค้า<input id="fBarcode" inputmode="numeric" value="${esc(p.barcode||'')}" placeholder="EAN-13 / UPC / Code 128"></label>
    <div class="upload-field"><b>รูปภาพเมนู</b><input id="fImageFile" class="file-input-hidden" type="file" accept="image/jpeg,image/png,image/webp"><button id="chooseProductImage" class="btn secondary" type="button">เลือกรูปภาพจากอุปกรณ์</button><small id="fImageStatus">เลือกรูปเพียงครั้งเดียว ระบบจะอัปโหลดและแสดงตัวอย่างให้อัตโนมัติ</small><img id="fImagePreview" class="upload-preview" src="${esc(p.image||'')}" ${p.image?'':'hidden'}><input id="fImage" type="hidden" value="${esc(p.image||'')}"></div>
  </div><section class="option-assign"><h3>ชุดตัวเลือกที่ใช้กับสินค้านี้</h3><p class="muted">เลือกชุดที่สร้างไว้แล้ว เช่น ระดับความหวาน / ขนาดแก้ว / ท็อปปิง</p>
    <div class="option-checks">${sets.map(s=>`<label class="checkline"><input type="checkbox" class="fOptionSet" value="${esc(s.id)}" ${selected.includes(String(s.id))?'checked':''}><span><b>${esc(s.name)}</b><small>${s.type==='multiple'?'เลือกได้หลายรายการ':'เลือกหนึ่งรายการ'} · ${(s.items||[]).length} ตัวเลือก</small></span></label>`).join('')||'<p class="muted">ยังไม่มีชุดตัวเลือก กด “สร้างชุดตัวเลือกใหม่”</p>'}</div>
    <button class="btn secondary small" id="createOptionFromProduct" type="button">+ สร้างชุดตัวเลือกใหม่</button>
  </section><div class="modal-actions"><button class="btn secondary" id="cancel">ยกเลิก</button><button class="btn" id="saveProduct">บันทึกสินค้า</button></div></div></div>`);
  $('#cancel').onclick=()=>$('#modal').remove();
  const imageInput=$('#fImageFile'),chooseImage=$('#chooseProductImage'),imageStatus=$('#fImageStatus'),saveProductButton=$('#saveProduct');
  let imageUploadInProgress=false;
  chooseImage.onclick=()=>{ if(!imageUploadInProgress) imageInput.click(); };
  imageInput.onchange=async e=>{
    const file=e.currentTarget.files&&e.currentTarget.files[0];
    if(!file)return;
    if(imageUploadInProgress)return;
    imageUploadInProgress=true;
    chooseImage.disabled=true;saveProductButton.disabled=true;
    chooseImage.textContent='กำลังอัปโหลดรูป…';
    // Show a local preview immediately; replace it with the permanent Drive URL after upload.
    const preview=$('#fImagePreview');
    const localPreviewUrl=URL.createObjectURL(file);
    if(preview){preview.src=localPreviewUrl;preview.hidden=false;}
    imageStatus.textContent='กำลังลดขนาดและส่งรูปภาพ…';
    try{
      const url=await uploadImage(file,'product');
      const imageField=$('#fImage'),livePreview=$('#fImagePreview');
      if(!imageField||!livePreview)throw new Error('หน้าต่างสินค้าเปลี่ยนไป กรุณาเปิดสินค้าอีกครั้ง');
      imageField.value=url;livePreview.src=url;livePreview.hidden=false;
      imageStatus.textContent='อัปโหลดสำเร็จแล้ว สามารถบันทึกสินค้าได้';
      chooseImage.textContent='เปลี่ยนรูปภาพ';toast('อัปโหลดรูปเมนูแล้ว');
    }catch(err){
      imageStatus.textContent='อัปโหลดไม่สำเร็จ: '+err.message;
      chooseImage.textContent='ลองเลือกรูปอีกครั้ง';toast(err.message);
    }finally{
      URL.revokeObjectURL(localPreviewUrl);
      imageUploadInProgress=false;chooseImage.disabled=false;saveProductButton.disabled=false;
      // Clear the picker value so choosing the same photo again also fires change on iPad/Safari.
      imageInput.value='';
    }
  };
  $('#createOptionFromProduct').onclick=()=>{$('#modal').remove();optionSetsModal();};
  $('#saveProduct').onclick=async()=>{
    if(imageUploadInProgress)return toast('กรุณารอให้อัปโหลดรูปเสร็จก่อน');
    const btn=$('#saveProduct');
    const stock=Number($('#fStock').value);
    if(!Number.isInteger(stock)||stock<0)return toast('สต็อกต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
    const optionSetIds=[...document.querySelectorAll('.fOptionSet:checked')].map(x=>x.value);
    await withBusy(btn,async()=>{
      try{
        const payload={id:p.id,name:$('#fName').value.trim(),category:$('#fCat').value.trim()||'ทั่วไป',price:Number($('#fPrice').value),cost:Number($('#fCost').value),stock,barcode:$('#fBarcode').value.trim(),image:$('#fImage').value,branchId:(state.role==='owner'?'*':state.branch),optionSetIds};
        const result=await api('saveProduct',payload);
        // Update the visible product list immediately; do not wait for a full bootstrap round-trip.
        const saved={...p,...payload,id:result.id||p.id,active:true};
        const index=state.data.products.findIndex(x=>String(x.id)===String(saved.id));
        if(index>=0)state.data.products[index]=saved;else state.data.products.push(saved);
        $('#modal')?.remove();
        render();
        toast('บันทึกสินค้าแล้ว · แสดงผลทันที');
        // Reconcile with Google Sheets in the background. A failed refresh must not undo the saved UI.
        load({silent:true}).catch(()=>{});
      }catch(e){toast('บันทึกสินค้าไม่สำเร็จ: '+e.message);}
    },'กำลังบันทึก…');
  };
}
function categoriesModal(editId=null) {
  const cats=state.data.categories||[];
  $('#app').insertAdjacentHTML('beforeend',`<div class="modal-back" id="categoryModal"><div class="modal modal-large"><h2>จัดการหมวดหมู่สินค้า</h2><p class="muted">สร้างหมวดหมู่ครั้งเดียว แล้วเลือกใช้ซ้ำได้ทุกครั้งที่เพิ่มหรือแก้ไขสินค้า</p>
  <div class="option-set-list">${cats.map(c=>`<div class="option-set-row"><div><b>${esc(c.name)}</b></div><div><button class="btn secondary small" data-category-edit="${esc(c.id)}">เปลี่ยนชื่อ</button> <button class="btn danger small" data-category-delete="${esc(c.id)}">ลบ</button></div></div>`).join('')||'<p class="muted">ยังไม่มีหมวดหมู่</p>'}</div>
  <hr><h3>เพิ่มหมวดหมู่ใหม่</h3><div class="toolbar"><input id="newCategoryName" class="field" placeholder="เช่น เครื่องดื่มเย็น / ของทานเล่น"><button id="saveNewCategory" class="btn" type="button">+ เพิ่มหมวดหมู่</button></div>
  <div class="modal-actions"><button class="btn secondary" id="closeCategoryModal">ปิด</button></div></div></div>`);
  $('#closeCategoryModal').onclick=()=>$('#categoryModal').remove();
  $('#saveNewCategory').onclick=async()=>{const name=$('#newCategoryName').value.trim();if(!name)return toast('กรุณาพิมพ์ชื่อหมวดหมู่');try{const r=await api('saveCategory',{name});state.data.categories=[...(state.data.categories||[]),{id:r.id,name:r.name,active:true}];render();categoriesModal();toast('เพิ่มหมวดหมู่แล้ว');}catch(e){toast(e.message);}};
  document.querySelectorAll('[data-category-edit]').forEach(b=>b.onclick=async()=>{const c=cats.find(x=>String(x.id)===String(b.dataset.categoryEdit));const name=prompt('เปลี่ยนชื่อหมวดหมู่',c?.name||'');if(name===null||!name.trim())return;try{const r=await api('saveCategory',{id:c.id,name:name.trim()});state.data.categories=state.data.categories.map(x=>String(x.id)===String(c.id)?{...x,name:r.name}:x);state.data.products.forEach(p=>{if(p.category===c.name)p.category=r.name;});render();toast('เปลี่ยนชื่อหมวดหมู่แล้ว');}catch(e){toast(e.message);}});
  document.querySelectorAll('[data-category-delete]').forEach(b=>b.onclick=async()=>{const c=cats.find(x=>String(x.id)===String(b.dataset.categoryDelete));if(!confirm('ยืนยันลบหมวดหมู่ '+c.name+' ?'))return;try{await api('deleteCategory',{id:c.id});state.data.categories=state.data.categories.filter(x=>String(x.id)!==String(c.id));render();toast('ลบหมวดหมู่แล้ว');}catch(e){toast(e.message);}});
}

function optionSetsModal(editId=null) {
  const sets=state.data.optionSets||[], editing=sets.find(x=>String(x.id)===String(editId));
  const items=editing?.items||[{name:'',price:0},{name:'',price:0}];
  const itemRows=items.map(it=>`<div class="option-item-row"><input class="osItemName" placeholder="ชื่อตัวเลือก เช่น หวานน้อย" value="${esc(it.name)}"><input class="osItemPrice" type="number" min="0" step="0.01" placeholder="ราคาเพิ่ม" value="${Number(it.price)||0}"><button class="btn danger small osRemove" type="button">ลบ</button></div>`).join('');
  $('#app').insertAdjacentHTML('beforeend',`<div class="modal-back" id="optionModal"><div class="modal modal-large"><h2>จัดการชุดตัวเลือกกลาง</h2><p class="muted">สร้างครั้งเดียว แล้วเลือกใช้กับสินค้าได้หลายรายการ</p>
    <div class="option-set-list">${sets.map(s=>`<div class="option-set-row"><div><b>${esc(s.name)}</b><small>${(s.items||[]).map(i=>esc(i.name)+' '+(Number(i.price)>0?'+'+money(i.price):'')).join(' · ')}</small></div><div><button class="btn secondary small" data-os-edit="${esc(s.id)}">แก้ไข</button> <button class="btn danger small" data-os-del="${esc(s.id)}">ลบ</button></div></div>`).join('')||'<p class="muted">ยังไม่มีชุดตัวเลือก</p>'}</div>
    <hr><h3>${editing?'แก้ไขชุดตัวเลือก':'สร้างชุดตัวเลือกใหม่'}</h3>
    <label>ชื่อชุดตัวเลือก<input id="osName" value="${esc(editing?.name||'')}" placeholder="เช่น ระดับความหวาน"></label>
    <div class="form-grid"><label>รูปแบบ<select id="osType"><option value="single" ${editing?.type!=='multiple'?'selected':''}>เลือกได้หนึ่งรายการ</option><option value="multiple" ${editing?.type==='multiple'?'selected':''}>เลือกได้หลายรายการ</option></select></label><label>จำเป็นต้องเลือก<select id="osRequired"><option value="false" ${!editing?.required?'selected':''}>ไม่บังคับ</option><option value="true" ${editing?.required?'selected':''}>บังคับเลือก</option></select></label><label>จำนวนขั้นต่ำ<input id="osMin" type="number" min="0" value="${editing?.minSelect??0}"></label><label>จำนวนสูงสุด<input id="osMax" type="number" min="1" value="${editing?.maxSelect??1}"></label></div>
    <h3>รายการตัวเลือกและราคาเพิ่ม</h3><div id="osItems">${itemRows}</div><button class="btn secondary small" id="osAddItem" type="button">+ เพิ่มตัวเลือก</button>
    <div class="modal-actions"><button class="btn secondary" id="osClose">ปิด</button><button class="btn" id="osSave">${editing?'บันทึกการแก้ไข':'บันทึกชุดตัวเลือก'}</button></div>
  </div></div>`);
  $('#osClose').onclick=()=>$('#optionModal').remove();
  $('#osAddItem').onclick=()=>$('#osItems').insertAdjacentHTML('beforeend',`<div class="option-item-row"><input class="osItemName" placeholder="ชื่อตัวเลือก"><input class="osItemPrice" type="number" min="0" step="0.01" placeholder="ราคาเพิ่ม" value="0"><button class="btn danger small osRemove" type="button">ลบ</button></div>`);
  $('#osItems').onclick=e=>{if(e.target.classList.contains('osRemove'))e.target.closest('.option-item-row').remove();};
  document.querySelectorAll('[data-os-edit]').forEach(b=>b.onclick=()=>{const id=b.dataset.osEdit;$('#optionModal').remove();optionSetsModal(id);});
  document.querySelectorAll('[data-os-del]').forEach(b=>b.onclick=async()=>{if(!confirm('ยืนยันปิดใช้งานชุดตัวเลือกนี้?'))return;try{await api('deleteOptionSet',{id:b.dataset.osDel});await load();optionSetsModal();toast('ลบชุดตัวเลือกแล้ว');}catch(e){toast(e.message);}});
  $('#osSave').onclick=async()=>{
    const rows=[...document.querySelectorAll('#osItems .option-item-row')].map(r=>({name:r.querySelector('.osItemName').value.trim(),price:Number(r.querySelector('.osItemPrice').value)||0})).filter(x=>x.name);
    const type=$('#osType').value,min=Number($('#osMin').value)||0,max=type==='single'?1:Number($('#osMax').value)||1;
    try{await api('saveOptionSet',{id:editing?.id,name:$('#osName').value,type,required:$('#osRequired').value==='true',minSelect:min,maxSelect:max,items:rows});$('#optionModal').remove();await load();optionSetsModal();toast('บันทึกชุดตัวเลือกแล้ว');}
    catch(e){toast(e.message);}
  };
}
async function saveSettings(){const o={};['shopName','paymentMode','promptPayId','promptPayName','promptPayQR','receiptFooter'].forEach(k=>o[k]=$('#'+k).value);const btn=$('#saveSettings');await withBusy(btn,async()=>{try{await api('saveSettings',o);toast('บันทึกการตั้งค่าแล้ว');load({silent:true});}catch(e){toast(e.message);}},'กำลังบันทึก…');}
async function addBranch(){const name=$('#branchName').value.trim();if(!name)return toast('กรุณาระบุชื่อสาขา');try{await api('addBranch',{name});await load();toast('เพิ่มสาขาแล้ว');}catch(e){toast(e.message);}}
async function addStaff(){const p={name:$('#staffName').value,pin:$('#staffPin').value,role:$('#staffRole').value,branchId:state.branch};try{await api('addStaff',p);toast('เพิ่มพนักงานแล้ว');}catch(e){toast(e.message);}}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
if(state.api){if(requestedMode){if(requestedMode==='customer'){const u=new URL('customer-display.html',location.href);u.search='';u.searchParams.set('branch',state.branch);u.searchParams.set('displayKey',getDisplayKey());u.searchParams.set('api',state.api);location.replace(u.toString());}else if(state.sessionToken){state.page=modePages[requestedMode]||'pos';render();load({silent:true});}else renderLogin();}else if(savedDeviceMode){state.deviceMode=savedDeviceMode;if(savedDeviceMode==='customer'){const u=new URL('customer-display.html',location.href);u.search='';u.searchParams.set('branch',state.branch);u.searchParams.set('displayKey',getDisplayKey());u.searchParams.set('api',state.api);location.replace(u.toString());}else if(state.sessionToken){state.page=modePages[savedDeviceMode]||'pos';render();load({silent:true});}else renderLogin();}else renderDevicePicker();}else renderSetup();
let syncTick=0;setInterval(()=>{if(state.api&&state.sessionToken&&document.visibilityState==='visible'){syncTick++;if(state.page==='kitchen')load({silent:true});else if(syncTick%2===0)load({silent:true});if(state.page==='pos')publishCustomerDisplay();}},2000);
