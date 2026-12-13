const SUPABASE_URL = window.DELISH_CONFIG?.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = window.DELISH_CONFIG?.SUPABASE_ANON_KEY || '';
const db = (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const toggle = document.querySelector('.nav-toggle');
const nav = document.querySelector('.nav');
toggle?.addEventListener('click', () => { const open=nav.classList.toggle('open'); toggle.setAttribute('aria-expanded',String(open)); toggle.textContent=open?'×':'☰'; });
document.querySelectorAll('.nav a').forEach(link=>link.addEventListener('click',()=>{nav.classList.remove('open');toggle?.setAttribute('aria-expanded','false');if(toggle)toggle.textContent='☰';}));
document.querySelectorAll('.filter').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('.filter').forEach(item=>item.classList.remove('active'));button.classList.add('active');const category=button.dataset.filter;document.querySelectorAll('.dish').forEach(card=>card.hidden=category!=='all'&&card.dataset.category!==category);}));
document.getElementById('year').textContent=new Date().getFullYear();

const cart = new Map();
const menuCards = [...document.querySelectorAll('.dish')];
menuCards.forEach(card=>{
  const id=card.dataset.menuId;
  const name=card.querySelector('h3').textContent.trim();
  const price=Number(card.querySelector('.dish-info b').textContent.replace(/[^0-9.]/g,''));
  card.querySelector('.add-to-cart').addEventListener('click',()=>{
    const item=cart.get(id)||{id,name,price,qty:0}; item.qty++; cart.set(id,item); renderCart();
    document.getElementById('order-panel').scrollIntoView({behavior:'smooth',block:'nearest'});
  });
});
function money(value){return 'GH₵'+Number(value).toFixed(2)}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));}
function renderCart(){
 const holder=document.getElementById('cart-items');let count=0,total=0;
 if(cart.size===0) holder.innerHTML='<p class="empty-cart">Your basket is empty. Add something delicious from the menu.</p>';
 else {holder.innerHTML='';cart.forEach((item,id)=>{count+=item.qty;total+=item.price*item.qty;const row=document.createElement('div');row.className='cart-row';row.innerHTML=`<div><strong>${escapeHtml(item.name)}</strong><br><span>${money(item.price)} each</span></div><div class="qty-controls"><button type="button" aria-label="Decrease quantity">−</button><b>${item.qty}</b><button type="button" aria-label="Increase quantity">+</button></div><button class="remove-item" type="button">REMOVE</button>`;const buttons=row.querySelectorAll('.qty-controls button');buttons[0].addEventListener('click',()=>changeQty(id,-1));buttons[1].addEventListener('click',()=>changeQty(id,1));row.querySelector('.remove-item').addEventListener('click',()=>{cart.delete(id);renderCart()});holder.appendChild(row);});}
 document.getElementById('cart-count').textContent=`${count} ITEM${count===1?'':'S'}`;document.getElementById('cart-total').textContent=money(total);
}
function changeQty(id,delta){const item=cart.get(id);if(!item)return;item.qty+=delta;if(item.qty<=0)cart.delete(id);renderCart()}

let liveLocation=null;
const deliveryFields=document.getElementById('delivery-fields');
document.querySelectorAll('input[name="fulfilment"]').forEach(input=>input.addEventListener('change',()=>{
 const delivery=input.value==='Delivery'&&input.checked;deliveryFields.hidden=!delivery;
 if(!delivery){liveLocation=null;document.getElementById('location-status').textContent='Your location has not been shared yet.';}
}));
document.getElementById('share-location').addEventListener('click',()=>{
 const status=document.getElementById('location-status');
 if(!navigator.geolocation){status.textContent='Location sharing is not supported by this browser. Please use a modern browser or choose pickup.';return;}
 status.textContent='Requesting permission…';
 navigator.geolocation.getCurrentPosition(position=>{
   liveLocation={lat:position.coords.latitude,lng:position.coords.longitude,accuracy:Math.round(position.coords.accuracy)};
   status.innerHTML=`<strong>Location shared.</strong> Accuracy about ${liveLocation.accuracy} metres. <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${liveLocation.lat},${liveLocation.lng}">Preview map ↗</a>`;
 },error=>{status.textContent=error.code===1?'Location permission was denied. Allow location access in your browser settings, or choose pickup.':'Could not get your location. Check GPS and try again.';},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
});

document.getElementById('checkout-form').addEventListener('submit',async event=>{
 event.preventDefault();const status=document.getElementById('checkout-status');
 if(cart.size===0){status.textContent='Please add at least one menu item.';return;}
 if(!db){status.textContent='Online ordering is not configured yet. The restaurant administrator must complete the Supabase setup in README.md.';return;}
 const form=event.currentTarget;const data=new FormData(form);const fulfilment=data.get('fulfilment');
 if(fulfilment==='Delivery'&&!liveLocation){status.textContent='Please share your live location before submitting a delivery order.';return;}
 const submit=form.querySelector('[type="submit"]');submit.disabled=true;submit.textContent='SUBMITTING…';status.textContent='Sending your order securely…';
 const payload={customer_name:String(data.get('customerName')).trim(),customer_phone:String(data.get('customerPhone')).trim(),fulfilment,delivery_address:String(data.get('deliveryAddress')||'').trim(),latitude:liveLocation?.lat??null,longitude:liveLocation?.lng??null,notes:String(data.get('notes')||'').trim(),items:[...cart.values()].map(({id,qty})=>({id,qty}))};
 try{
   const {data:result,error}=await db.rpc('create_delish_order',{p_order:payload});
   if(error)throw error;
   const order=result?.[0]||result;
   if(!order?.order_id||!order?.tracking_token)throw new Error('The order was not returned by the ordering service.');
   cart.clear();renderCart();
   window.location.href=`order.html?id=${encodeURIComponent(order.order_id)}&token=${encodeURIComponent(order.tracking_token)}`;
 }catch(error){console.error(error);status.textContent=error.message||'Could not submit your order. Please try again.';submit.disabled=false;submit.textContent='SUBMIT ORDER FOR ACCEPTANCE ↗';}
});
// DE'LISH INTRO SCREEN
window.addEventListener('load', () => {
  const intro = document.getElementById('intro-screen');

  if (!intro) return;

  setTimeout(() => {
    intro.classList.add('intro-hidden');

    setTimeout(() => {
      intro.remove();
    }, 1000);

  }, 2500);
});
