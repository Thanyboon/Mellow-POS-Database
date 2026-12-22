/* หน้าสั่งอาหารสาธารณะสำหรับลูกค้าสแกน QR */
const $=s=>document.querySelector(s);
const params=new URLSearchParams(location.search);
const API=(params.get('api')||'').trim(),BRANCH=params.get('branch')||'BR001',TABLE=params.get('table')||'หน้าร้าน';
let trackingTimer=null;
let data={products:[],settings:{}},cart=[],busy=false;
const money=n=>'฿'+Number(n||0).toLocaleString('th-TH',{maximumFractionDigits:2});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function api(action,payload={}){return new Promise((resolve,reject)=>{if(!API){reject(Error('ลิงก์ร้านค้าไม่สมบูรณ์ กรุณาสแกน QR ใหม่'));return;}
 const data64=btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const cb='mellowCustomer'+Date.now()+Math.floor(Math.random()*1000),script=document.createElement('script');
 const timer=setTimeout(()=>{delete window[cb];script.remove();reject(Error('เชื่อมต่อร้านไม่สำเร็จ กรุณาลองใหม่'));},12000);
 window[cb]=r=>{clearTimeout(timer);delete window[cb];script.remove();r?.ok?resolve(r):reject(Error(r?.error||'เกิดข้อผิดพลาด'));};
 script.onerror=()=>{clearTimeout(timer);delete window[cb];reject(Error('เชื่อมต่อร้านไม่สำเร็จ'));};
 script.src=API.replace(/\/$/,'')+'?action='+encodeURIComponent(action)+'&data='+encodeURIComponent(data64)+'&callback='+cb;
 document.body.appendChild(script);
});}
function render(){
 const total=cart.reduce((s,x)=>s+x.price*x.qty,0);
 const cats=['ทั้งหมด',...new Set(data.products.map(p=>p.category||'อื่นๆ'))];
 $('#customerApp').innerHTML=`<header class="customer-head"><div class="customer-brand"><span class="customer-logo">☕</span><div><b>${esc(data.settings.shopName||'MELLOW CAFÉ')}</b><small>${esc(TABLE)}</small></div></div><span class="customer-tag">เมนูออนไลน์</span></header>
 <main class="customer-main"><section class="customer-welcome"><h1>สั่งอะไรดีวันนี้?</h1><p>เลือกเมนูที่ต้องการ แล้วกดยืนยันออเดอร์ได้เลย</p></section>
 <div class="customer-cats">${cats.map(c=>`<button class="customer-cat ${window.customerCat===c?'selected':''}" data-customer-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
 <section class="customer-products">${data.products.filter(p=>(!window.customerCat||window.customerCat==='ทั้งหมด'||p.category===window.customerCat)&&Number(p.stock)>0).map(p=>`<article class="customer-product">${p.image?`<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">`:`<div class="customer-product-placeholder">☕</div>`}<div class="customer-product-info"><b>${esc(p.name)}</b><small>${esc(p.category||'')}</small><div class="customer-product-bottom"><strong>${money(p.price)}</strong><button data-add-customer="${esc(p.id)}" aria-label="เพิ่ม ${esc(p.name)}">+</button></div></div></article>`).join('')||'<p class="muted">ขณะนี้ไม่มีเมนูพร้อมจำหน่าย</p>'}</section>
 <section class="customer-cart"><div class="customer-cart-title"><h2>รายการที่สั่ง</h2><span>${cart.reduce((s,x)=>s+x.qty,0)} รายการ</span></div>${cart.map((x,i)=>`<div class="customer-cart-row"><div><b>${esc(x.name)}</b><small>${money(x.price)} / รายการ</small></div><div class="customer-qty"><button data-dec-customer="${i}">−</button><b>${x.qty}</b><button data-inc-customer="${i}">+</button></div><strong>${money(x.price*x.qty)}</strong></div>`).join('')||'<p class="muted">ยังไม่ได้เลือกเมนู</p>'}
 <label class="customer-note">หมายเหตุถึงร้าน<textarea id="customerNote" placeholder="เช่น ไม่ใส่น้ำตาล, ไม่ใส่ผัก"></textarea></label><div class="customer-total"><span>ยอดรวม</span><strong>${money(total)}</strong></div><button class="customer-submit" id="sendCustomerOrder" ${!cart.length||busy?'disabled':''}>ยืนยันสั่งอาหาร · ${money(total)}</button><small class="customer-disclaimer">โปรดตรวจสอบรายการก่อนยืนยัน ร้านจะได้รับออเดอร์ทันที</small></section></main>`;
 document.querySelectorAll('[data-customer-cat]').forEach(b=>b.onclick=()=>{window.customerCat=b.dataset.customerCat;render();});
 document.querySelectorAll('[data-add-customer]').forEach(b=>b.onclick=()=>{const p=data.products.find(x=>String(x.id)===b.dataset.addCustomer);if(!p)return;const old=cart.find(x=>x.productId===p.id);if(old)old.qty++;else cart.push({productId:p.id,name:p.name,price:Number(p.price),qty:1,options:[]});render();});
 document.querySelectorAll('[data-inc-customer]').forEach(b=>b.onclick=()=>{cart[Number(b.dataset.incCustomer)].qty++;render();});
 document.querySelectorAll('[data-dec-customer]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.decCustomer);cart[i].qty--;if(cart[i].qty<=0)cart.splice(i,1);render();});
 $('#sendCustomerOrder')?.addEventListener('click',placeOrder);
}
async function placeOrder(){
 if(busy||!cart.length)return;
 const note=$('#customerNote')?.value||'';
 busy=true;render();
 try{
  const r=await api('saveOrder',{branchId:BRANCH,channel:'สแกนสั่ง',tableName:TABLE,customer:'ลูกค้าสแกน QR',note,items:cart.map(x=>({...x}))});
  const mode=r.paymentMode||data.settings.paymentMode||'manual';
  const payBlock=mode==='none'?'<div class="customer-paid-note">ร้านตั้งค่าให้ไม่ต้องยืนยันชำระเงินในระบบ กรุณารอร้านรับออเดอร์</div>':
   `<div class="customer-pay-box"><h2>ชำระเงิน</h2>${data.settings.promptPayQR?`<img class="customer-pay-qr" src="${esc(data.settings.promptPayQR)}" alt="QR พร้อมเพย์">`:''}<b>${money(r.total)}</b><p>โอนผ่านพร้อมเพย์ ${esc(data.settings.promptPayId||'')} ${esc(data.settings.promptPayName||'')}</p><label class="customer-slip">แนบสลิปการโอน<input type="file" id="customerSlip" accept="image/*"></label><button class="customer-submit" id="sendSlip">ส่งสลิปให้ร้านตรวจสอบ</button><small>ออเดอร์ถูกส่งเข้าร้านแล้ว สถานะชำระเงินจะรอตรวจสอบจนกว่าพนักงานยืนยัน</small></div>`;
  $('#customerApp').innerHTML=`<main class="customer-success"><div class="customer-success-icon">✓</div><h1>รับออเดอร์แล้ว</h1><p>เลขที่ออเดอร์</p><strong class="customer-order-number">${esc(r.orderNo)}</strong><p>ยอดชำระ ${money(r.total)}</p><section class="customer-track" id="customerTrack"><h2>ติดตามสถานะออเดอร์</h2><strong class="track-status">รอรับออเดอร์</strong><p>หน้านี้จะอัปเดตสถานะให้อัตโนมัติ</p></section>${payBlock}<a href="customer.html?api=${encodeURIComponent(API)}&branch=${encodeURIComponent(BRANCH)}&table=${encodeURIComponent(TABLE)}" class="customer-back">กลับไปเลือกเมนู</a></main>`;
  if(mode!=='none')$('#sendSlip')?.addEventListener('click',()=>uploadSlip(r.id));
  startTracking(r.trackingToken);
 }catch(e){busy=false;render();alert(e.message);}
}

async function startTracking(token){
 if(!token)return;const update=async()=>{try{const r=await api('trackOrder',{token});const box=$('#customerTrack');if(!box)return;const steps=['รอรับออเดอร์','กำลังทำ','เสร็จแล้ว','ส่งมอบ'],idx=steps.indexOf(r.order.status);box.innerHTML=`<h2>ติดตามสถานะออเดอร์</h2><div class="track-steps">${steps.map((x,i)=>`<div class="track-step ${i<=idx?'done':''}"><span>${i<idx?'✓':i+1}</span><small>${x==='เสร็จแล้ว'?'พร้อมรับ':x}</small></div>`).join('')}</div><strong class="track-status">${esc(r.order.status)}</strong><p>สถานะชำระเงิน: ${esc(r.order.paymentStatus)}</p><small>อัปเดตล่าสุด ${new Date(r.order.statusUpdatedAt||Date.now()).toLocaleTimeString('th-TH')}</small>`;}catch(e){}}
 await update();if(trackingTimer)clearInterval(trackingTimer);trackingTimer=setInterval(update,12000);
}
async function uploadSlip(orderId){
 const file=$('#customerSlip')?.files?.[0];if(!file)return alert('กรุณาเลือกรูปสลิปก่อน');
 if(file.size>12*1024*1024)return alert('ไฟล์สลิปต้องไม่เกิน 12 MB');
 try{
  const dataUrl=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('อ่านรูปไม่สำเร็จ'));r.readAsDataURL(file);});
  const img=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(Error('เปิดรูปไม่สำเร็จ'));im.src=dataUrl;});
  const scale=Math.min(1,1400/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await new Promise(res=>canvas.toBlob(res,'image/jpeg',0.84));
  const base64=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(',')[1]);r.onerror=()=>rej(Error('เตรียมรูปไม่สำเร็จ'));r.readAsDataURL(blob);});
  if(base64.length>3400000)throw Error('รูปสลิปใหญ่เกินไป กรุณาเลือกรูปใหม่');
  const uploadId='IMG'+Date.now().toString(36)+Math.random().toString(36).slice(2,12);
  await fetch(API,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action:'imageUploadDirect',payload:{uploadId,name:file.name,mimeType:'image/jpeg',purpose:'paymentSlip',base64}})});
  let uploaded=null;
  for(let i=0;i<40;i++){await new Promise(res=>setTimeout(res,1000));const s=await api('imageUploadStatus',{uploadId});if(s.pending)continue;if(!s.ok)throw Error(s.error||'อัปโหลดสลิปไม่สำเร็จ');uploaded=s;break;}
  if(!uploaded)throw Error('อัปโหลดสลิปใช้เวลานานเกินไป');
  await api('submitPaymentSlip',{orderId,slipUrl:uploaded.url});
  $('.customer-pay-box').innerHTML='<h2>ส่งสลิปแล้ว</h2><p>ร้านได้รับสลิปแล้ว กรุณารอพนักงานตรวจสอบการชำระเงิน</p>';
 }catch(e){alert(e.message);}
}
async function init(){
 if(!API){$('#customerApp').innerHTML='<main class="customer-success"><h2>ลิงก์สั่งอาหารไม่ถูกต้อง</h2><p>กรุณาสแกน QR Code จากร้านอีกครั้ง</p></main>';return;}
 try{const d=await api('bootstrap',{branchId:BRANCH,public:true});data=d;render();}
 catch(e){$('#customerApp').innerHTML=`<main class="customer-success"><h2>เชื่อมต่อร้านไม่ได้</h2><p>${esc(e.message)}</p></main>`;}
}
init();
