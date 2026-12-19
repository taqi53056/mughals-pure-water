/* MUGHAL'S PURE WATER — customer 19L order requests.
   Requests are intent records only: no sales, stock, bill, or delivery mutation. */
async function loadCustomerOrderRequests(){
 const form=$("customerOrderRequestForm"),list=$("customerOrderRequests");
 if(!form||!list||!myCustomer||$("app")?.dataset.portal!=="customer")return;
 form.innerHTML='<label for="customerOrderDate">مطلوبہ ڈلیوری کی تاریخ</label><input id="customerOrderDate" type="date" min="'+today()+'" value="'+today()+'" required><label for="customerOrderQty">19L بوتلوں کی تعداد</label><input id="customerOrderQty" type="number" min="1" max="100" step="1" value="1" required><label for="customerOrderEmpties">واپس دینے والی خالی بوتلیں (تخمینہ)</label><input id="customerOrderEmpties" type="number" min="0" max="500" step="1" value="0" required><label for="customerOrderAddress">ڈلیوری کا پتہ</label><textarea id="customerOrderAddress" rows="2" maxlength="500" required>'+esc(myCustomer.address||"")+'</textarea><label for="customerOrderNote">اضافی ہدایت (اختیاری)</label><textarea id="customerOrderNote" rows="2" maxlength="500" placeholder="قریب کی نشانی یا ضروری ہدایت"></textarea><button id="customerOrderSubmit" type="button" onclick="submitCustomerOrderRequest()">ڈلیوری درخواست بھیجیں</button><p id="customerOrderSubmitStatus" class="muted" role="status" aria-live="polite"></p>';
 const {data,error}=await db.from("customer_order_requests").select("id,bottles_requested,empty_bottles_expected,requested_delivery_date,delivery_address,customer_note,status,admin_note,created_at").eq("customer_id",myCustomer.id).order("created_at",{ascending:false}).limit(30);
 if(error){list.innerHTML='<div class="customer-empty">درخواستوں کی ہسٹری لوڈ نہیں ہوسکی: '+esc(error.message)+'</div>';return;}
 const labels={pending:"زیرِ جائزہ",approved:"منظور",rejected:"مسترد",cancelled:"منسوخ",fulfilled:"ڈلیوری مکمل"};
 list.innerHTML='<h3>میری درخواستیں</h3>'+(data||[]).map(r=>'<article class="customer-record"><div class="customer-record-head"><b>'+esc(r.requested_delivery_date)+'</b><span class="customer-order-status '+esc(r.status)+'">'+(labels[r.status]||esc(r.status))+'</span></div><p>19L بوتلیں: <b>'+Number(r.bottles_requested)+'</b> — خالی بوتلیں: <b>'+Number(r.empty_bottles_expected)+'</b></p><p>پتہ: '+esc(r.delivery_address)+'</p>'+(r.customer_note?'<p>ہدایت: '+esc(r.customer_note)+'</p>':'')+(r.admin_note?'<p>انتظامیہ کا جواب: '+esc(r.admin_note)+'</p>':'')+(['pending','approved'].includes(r.status)?'<button type="button" class="secondary" onclick="cancelCustomerOrderRequest(\''+esc(r.id)+'\',this)">درخواست منسوخ کریں</button>':'')+'</article>').join("")||'<div class="customer-empty">ابھی کوئی درخواست نہیں بھیجی گئی۔</div>';
}
async function submitCustomerOrderRequest(){
 const button=$("customerOrderSubmit"),status=$("customerOrderSubmitStatus");
 if(!button||button.disabled||!myCustomer)return;
 const date=$("customerOrderDate")?.value||"",qty=Number($("customerOrderQty")?.value),empties=Number($("customerOrderEmpties")?.value),address=$("customerOrderAddress")?.value.trim()||"",note=$("customerOrderNote")?.value.trim()||"";
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<today()){if(status)status.textContent="مطلوبہ تاریخ آج یا اس کے بعد منتخب کریں۔";return;}
 if(!Number.isInteger(qty)||qty<1||qty>100){if(status)status.textContent="بوتلوں کی تعداد 1 سے 100 کے درمیان درست عدد ہونی چاہیے۔";return;}
 if(!Number.isInteger(empties)||empties<0||empties>500){if(status)status.textContent="خالی بوتلوں کی تعداد 0 سے 500 کے درمیان ہونی چاہیے۔";return;}
 if(address.length<5||address.length>500||note.length>500){if(status)status.textContent="پتہ کم از کم 5 اور زیادہ سے زیادہ 500 حروف میں درج کریں۔";return;}
 button.disabled=true;if(status)status.textContent="درخواست محفوظ کی جا رہی ہے...";
 const requestId=mpwPendingRequestId("customer-19l-order",String(myCustomer.id));
 const requestPayload={customer_id:myCustomer.id,product_code:"19L",bottles_requested:qty,empty_bottles_expected:empties,requested_delivery_date:date,delivery_address:address,customer_note:note||null,status:"pending"};
 try{
  const {data,error}=await db.from("customer_order_requests").insert({id:requestId,...requestPayload}).select("id").single();
  if(error){
   if(error.code==="23505"){
    const retry=await db.from("customer_order_requests").select("id,customer_id,product_code,bottles_requested,empty_bottles_expected,requested_delivery_date,delivery_address,customer_note").eq("id",requestId).eq("customer_id",myCustomer.id).maybeSingle();
    if(retry.error||!retry.data)throw error;
    const existing=retry.data;
    const sameRequest=Number(existing.customer_id)===Number(requestPayload.customer_id)&&existing.product_code===requestPayload.product_code&&Number(existing.bottles_requested)===qty&&Number(existing.empty_bottles_expected)===empties&&existing.requested_delivery_date===date&&existing.delivery_address===address&&(existing.customer_note||"")===note;
    if(!sameRequest){
     mpwClearPendingRequestId("customer-19l-order");
     await loadCustomerOrderRequests();
     throw new Error("پچھلی کوشش کی درخواست پہلے ہی محفوظ ہو چکی ہے، مگر اس کی تفصیل موجودہ فارم سے مختلف ہے۔ ہسٹری دیکھیں؛ الگ نئی درخواست درکار ہو تو دوبارہ بھیجیں۔");
    }
   }else throw error;
  }else if(!data?.id)throw new Error("درخواست محفوظ ہونے کی تصدیق نہیں ہوئی۔");
  mpwClearPendingRequestId("customer-19l-order");
  $("customerOrderNote").value="";if(status)status.textContent="درخواست محفوظ ہوگئی۔ انتظامیہ کے جائزے کے بعد اس کی حالت یہاں دکھائی جائے گی۔";await loadCustomerOrderRequests();
 }catch(e){if(status)status.textContent="درخواست محفوظ نہیں ہوئی: "+(e?.message||String(e));}
 finally{button.disabled=false;}
}
const customerOrderStatusLabels={pending:"زیرِ جائزہ",approved:"منظور",rejected:"مسترد",cancelled:"منسوخ",fulfilled:"ڈلیوری مکمل"};
async function loadCustomerOrderAdminQueue(){
 const box=$("customerOrderAdminQueue");
 if(!box||!user||myCustomer||$("app")?.dataset.portal!=="admin"||currentModule!=="customers")return;
 box.textContent="درخواستیں لوڈ ہو رہی ہیں...";
 const {data,error}=await db.from("customer_order_requests").select("id,customer_id,bottles_requested,empty_bottles_expected,requested_delivery_date,delivery_address,customer_note,status,admin_note,fulfilled_delivery_id,created_at").order("created_at",{ascending:false}).limit(100);
 if(error){box.innerHTML='<div class="customer-empty">درخواستیں لوڈ نہیں ہوئیں: '+esc(error.message)+'</div>';return;}
 const rows=data||[];if(!rows.length){box.innerHTML='<div class="customer-empty">ابھی کوئی کسٹمر آرڈر درخواست موجود نہیں۔</div>';return;}
 const ids=[...new Set(rows.map(r=>Number(r.customer_id)).filter(Number.isSafeInteger))],used=new Set(rows.map(r=>Number(r.fulfilled_delivery_id)).filter(Boolean));let deliveries=[];
 if(ids.length){const result=await db.from("customer_19l_deliveries").select("id,customer_id,delivery_date,successful_bottles").in("customer_id",ids).order("delivery_date",{ascending:false}).limit(500);if(result.error){box.innerHTML='<div class="customer-empty">محفوظ ڈلیوری ریکارڈ لوڈ نہیں ہوئے؛ درخواستوں کو مکمل ظاہر کرنے سے پہلے دوبارہ کوشش کریں: '+esc(result.error.message)+'</div>';return;}deliveries=result.data||[];}
 box.innerHTML='<div class="customer-order-list">'+rows.map(r=>{
  const customer=customerList.find(c=>Number(c.id)===Number(r.customer_id)),linked=deliveries.filter(d=>Number(d.customer_id)===Number(r.customer_id)&&String(d.delivery_date)>=String(r.requested_delivery_date)&&Number(d.successful_bottles||0)>=Number(r.bottles_requested)&&!used.has(Number(d.id))),status=customerOrderStatusLabels[r.status]||r.status;let actions="";
  if(r.status==="pending")actions='<div class="customer-order-admin-actions"><textarea id="orderAdminNote-'+esc(r.id)+'" rows="2" maxlength="500" placeholder="اختیاری جواب / وجہ"></textarea><button type="button" data-order-id="'+esc(r.id)+'" data-next-status="approved" onclick="updateCustomerOrderRequest(this.dataset.orderId,this.dataset.nextStatus,this)">منظور کریں</button><button type="button" class="secondary" data-order-id="'+esc(r.id)+'" data-next-status="rejected" onclick="updateCustomerOrderRequest(this.dataset.orderId,this.dataset.nextStatus,this)">مسترد کریں</button></div>';
  else if(r.status==="approved")actions='<div class="customer-order-admin-actions"><textarea id="orderAdminNote-'+esc(r.id)+'" rows="2" maxlength="500" placeholder="اختیاری نوٹ"></textarea><select id="orderDelivery-'+esc(r.id)+'" onchange="refreshCustomerOrderDeliveryOptions(this)"><option value="">اصل محفوظ ڈلیوری منتخب کریں</option>'+linked.map(d=>'<option value="'+Number(d.id)+'">'+esc(d.delivery_date)+' — '+Number(d.successful_bottles||0)+' کامیاب بوتلیں (ریکارڈ #'+Number(d.id)+')</option>').join("")+'</select><button type="button" class="wide" data-order-id="'+esc(r.id)+'" data-next-status="fulfilled" '+(linked.length?'':'disabled')+' onclick="updateCustomerOrderRequest(this.dataset.orderId,this.dataset.nextStatus,this)">مکمل ڈلیوری سے منسلک کریں</button><small class="muted wide">صرف پہلے سے محفوظ اسی گاہک کی ڈلیوری منتخب کریں۔ یہاں نئی فروخت یا ڈلیوری نہیں بنتی۔</small></div>';
  return '<article class="customer-order-item"><div class="customer-order-item-head"><b>'+esc(customer?.name||("کسٹمر #"+r.customer_id))+' — '+esc(customer?.customer_code||"")+'</b><span class="customer-order-status '+esc(r.status)+'">'+esc(status)+'</span></div><p>درخواست: '+esc(r.requested_delivery_date)+' — '+Number(r.bottles_requested)+' عدد 19L بوتلیں؛ خالی بوتلیں (تخمینہ): '+Number(r.empty_bottles_expected)+'</p><p>موبائل: '+esc(customer?.mobile||"درج نہیں")+'<br>پتہ: '+esc(r.delivery_address)+'</p>'+(r.customer_note?'<p>گاہک کی ہدایت: '+esc(r.customer_note)+'</p>':'')+(r.admin_note?'<p>پچھلا انتظامی نوٹ: '+esc(r.admin_note)+'</p>':'')+actions+'</article>';
 }).join("")+'</div>';
}
function refreshCustomerOrderDeliveryOptions(changedSelect){
 const selects=Array.from(document.querySelectorAll('select[id^="orderDelivery-"]'));
 const selectedValues=selects.map(select=>select.value).filter(Boolean);
 selects.forEach(select=>{
  const ownValue=select.value;
  Array.from(select.options).forEach(option=>{
   if(!option.value)return;
   option.disabled=selectedValues.includes(option.value)&&option.value!==ownValue;
  });
 });
}
async function updateCustomerOrderRequest(id,nextStatus,button){
 if(!user||myCustomer||!["approved","rejected","fulfilled"].includes(nextStatus)||button?.disabled)return;
 const note=($("orderAdminNote-"+id)?.value||"").trim();if(note.length>500){msg("انتظامی نوٹ 500 حروف سے زیادہ نہیں ہو سکتا۔");return;}
 const update={status:nextStatus,admin_note:note||null};let expectedStatus="pending",deliveryId=null;
 if(nextStatus==="fulfilled"){expectedStatus="approved";deliveryId=Number($("orderDelivery-"+id)?.value);if(!Number.isSafeInteger(deliveryId)||deliveryId<=0){msg("اصل محفوظ ڈلیوری منتخب کریں۔");return;}const duplicateSelection=Array.from(document.querySelectorAll('select[id^="orderDelivery-"]')).filter(select=>select.value===String(deliveryId)).length>1;if(duplicateSelection){msg("ایک ہی ڈلیوری پہلے دوسری درخواست کے لیے منتخب ہے؛ ہر درخواست کے لیے الگ محفوظ ڈلیوری منتخب کریں۔");return;}update.fulfilled_delivery_id=deliveryId;}
 if(!confirm("کیا آپ یہ کارروائی کرنا چاہتے ہیں؟ "+(nextStatus==="approved"?"درخواست منظور":nextStatus==="rejected"?"درخواست مسترد":"اصل ڈلیوری سے مکمل")+"۔"))return;
 if(button)button.disabled=true;
 try{
  const {data:request,error:requestError}=await db.from("customer_order_requests").select("id,customer_id,requested_delivery_date,bottles_requested").eq("id",id).eq("status",expectedStatus).maybeSingle();
  if(requestError)throw requestError;if(!request)throw new Error("درخواست کی موجودہ حالت تبدیل ہو چکی ہے؛ فہرست تازہ کریں۔");
  if(nextStatus==="fulfilled"){
   const {data:delivery,error:deliveryError}=await db.from("customer_19l_deliveries").select("id,customer_id,delivery_date,successful_bottles").eq("id",deliveryId).eq("customer_id",request.customer_id).maybeSingle();if(deliveryError)throw deliveryError;if(!delivery)throw new Error("منتخب ڈلیوری اسی گاہک کی موجودہ محفوظ ڈلیوری نہیں ہے۔");if(String(delivery.delivery_date)<String(request.requested_delivery_date)||Number(delivery.successful_bottles||0)<Number(request.bottles_requested))throw new Error("اس ڈلیوری کی تاریخ یا کامیاب بوتلوں کی تعداد درخواست پوری نہیں کرتی۔");
  }
  const {data,error}=await db.from("customer_order_requests").update(update).eq("id",id).eq("status",expectedStatus).select("id,status,fulfilled_delivery_id").maybeSingle();if(error)throw error;if(!data)throw new Error("ریکارڈ تبدیل نہیں ہوا؛ ممکن ہے درخواست کی حالت پہلے ہی بدل چکی ہو۔ فہرست تازہ کریں۔");
  const title="آپ کی ڈلیوری درخواست کی تازہ کاری";
  const message=nextStatus==="approved"?"آپ کی "+request.bottles_requested+" عدد 19L بوتلوں کی درخواست منظور ہوگئی ہے۔ مطلوبہ تاریخ: "+request.requested_delivery_date+"۔":nextStatus==="rejected"?"آپ کی 19L ڈلیوری درخواست منظور نہیں ہو سکی۔"+(note?" وجہ / نوٹ: "+note:""): "آپ کی 19L ڈلیوری درخواست کے مطابق اصل ڈلیوری مکمل درج ہوگئی ہے۔";
  const notice=await db.from("customer_notifications").insert({customer_id:request.customer_id,title,message,notification_type:"order",reference_key:"customer-order-"+id});
  let noticeText="";
  if(notice.error){console.warn("Order request notification could not be saved",notice.error);noticeText=" تاہم کسٹمر کی اطلاع محفوظ نہیں ہو سکی۔";}
  else{
   const push=await notifyCustomerPush(request.customer_id,title,message);
   if(push?.error||Number(push?.sent||0)<1)noticeText=" ایپ کے اندر اطلاع محفوظ ہے؛ موبائل Push فعال نہ ہونے کی وجہ سے فوری Push نہیں پہنچی۔";
  }
  msg("کسٹمر آرڈر درخواست کی حالت محفوظ ہوگئی۔ اصل فروخت، بل اور اسٹاک میں کوئی نیا اندراج نہیں کیا گیا۔"+noticeText,true);await loadCustomerOrderAdminQueue();
 }catch(e){msg("درخواست اپ ڈیٹ نہیں ہوئی: "+(e?.message||String(e)));}
 finally{if(button)button.disabled=false;}
}

async function cancelCustomerOrderRequest(id,button){
 if(!myCustomer||$("app")?.dataset.portal!=="customer"||button?.disabled)return;
 if(!confirm("کیا آپ یہ ڈلیوری درخواست منسوخ کرنا چاہتے ہیں؟"))return;
 if(button)button.disabled=true;
 try{
  const {data,error}=await db.from("customer_order_requests").update({status:"cancelled"}).eq("id",id).eq("customer_id",myCustomer.id).in("status",["pending","approved"]).select("id,status").maybeSingle();
  if(error)throw error;
  if(!data)throw new Error("درخواست کی حالت تبدیل ہو چکی ہے؛ فہرست تازہ کریں۔");
  await loadCustomerOrderRequests();
 }catch(e){
  const status=$("customerOrderSubmitStatus");
  if(status)status.textContent="درخواست منسوخ نہیں ہوئی: "+(e?.message||String(e));
 }finally{if(button)button.disabled=false;}
}
