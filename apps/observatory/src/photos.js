/* One private attachment per message, kept in this tab only. The same control
   serves the home dialogue and task correspondence without sharing drafts. */
const LuoPhotos=(()=>{
 const limit=448*1024, drafts=new Map(), cache=new Map(), flights=new Map()
 const mime='image/jpeg',prefix='data:'+mime+';base64,',storagePrefix='ke-photo-v1:'
 let epoch=0,viewer=null
 const saveSlot=(key,img)=>{
  try{
   if(typeof sessionStorage==='undefined')return
   if(img?.data&&img?.sha256)sessionStorage.setItem(storagePrefix+key,JSON.stringify({data:img.data,sha256:img.sha256}))
   else sessionStorage.removeItem(storagePrefix+key)
  }catch{}
 }
 const loadSlot=key=>{
  try{
   if(typeof sessionStorage==='undefined')return null
   const raw=sessionStorage.getItem(storagePrefix+key)
   if(!raw)return null
   const p=JSON.parse(raw)
   if(typeof p?.data==='string'&&/^[a-f0-9]{64}$/.test(p?.sha256||''))return {data:p.data,sha256:p.sha256}
  }catch{}
  return null
 }
 const clearSaved=()=>{
  try{
   if(typeof sessionStorage==='undefined')return
   const keys=[]
   for(let i=0;i<sessionStorage.length;i++){
    const k=sessionStorage.key(i);if(k?.startsWith(storagePrefix))keys.push(k)
   }
   for(const k of keys)sessionStorage.removeItem(k)
  }catch{}
 }
 const get=key=>{
  if(!drafts.has(key)){
   const restored=loadSlot(key)
   if(restored)drafts.set(key,{image:restored,pending:false,token:0,error:''})
  }
  return drafts.get(key)
 }
 const slot=key=>{
  if(!drafts.has(key)){
   const restored=loadSlot(key)
   drafts.set(key,{image:restored,pending:false,token:0,error:''})
  }
  return drafts.get(key)
 }
 function clear(){
  epoch++;drafts.clear();cache.clear();flights.clear();clearSaved()
  for(const o of watchers)o.io.disconnect();watchers.clear()
  viewer?.close();viewer=null
 }
 function remember(id,digest,data){
  if(!id)return
  cache.set(id+':'+digest,prefix+data)
  if(cache.size>8)cache.delete(cache.keys().next().value)
 }
 function consume(key,image,id){
  if(!image)return
  remember(id,image.sha256,image.data)
  const s=drafts.get(key)
  if(s?.image===image){s.image=null;s.error='';s.token++;s.pending=false;saveSlot(key,null)}
 }
 function tools(){
  const mark='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="9" cy="9.5" r="1.5"/><path d="M4 17l4-4 3 3 5-6 5 5"/></svg>'
  return '<span class="photo-tools" data-photo-tools><input type="file" hidden accept="image/jpeg,image/png,image/webp,image/avif" data-photo-file>'+
   '<button type="button" class="photo-choose" aria-label="添加图片" title="添加图片，也可直接粘贴或拖入">'+mark+'</button></span>'
 }
 const tray=()=>'<div class="photo-tray" data-photo-tray hidden><button type="button" class="photo-preview" aria-label="预览待发图片" hidden><img alt="待发送图片"></button><span class="photo-status" role="status"></span><button type="button" class="photo-remove" aria-label="移除图片" hidden>'+icon('X',17)+'</button></div>'
 const fileData=blob=>new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onerror=()=>reject(Error('读取图片失败'))
  reader.onload=()=>resolve(String(reader.result).split(',')[1])
  reader.readAsDataURL(blob)
 })
 async function prepare(file){
  if(!file||!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type))throw Error('请选择 JPG、PNG、WebP 或 AVIF 图片。')
  if(file.size>20*1024*1024)throw Error('请选择不超过 20 MB 的图片。')
  const url=URL.createObjectURL(file),image=new Image()
  const c=document.createElement('canvas')
  try{
   image.src=url
   try{await image.decode()}catch{throw Error('无法打开这张图片，请换一张试试。')}
   const w=image.naturalWidth,h=image.naturalHeight
   if(!w||!h||w*h>64e6)throw Error('分辨率太大，请先裁剪图片。')
   let scale=Math.min(1,2048/Math.max(w,h))
   // Decoding into opaque pixels strips EXIF, GPS and the local filename.
   // Try preserving small text before reducing long-edge resolution.
   for(const quality of [.91,.82,.82,.79,.77,.73]){
    c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale))
    const ctx=c.getContext('2d',{alpha:false})
    ctx.imageSmoothingQuality='high'
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height)
    const blob=await new Promise(resolve=>c.toBlob(resolve,mime,quality))
    if(!blob||blob.type!==mime)break
    if(blob.size<=limit){
     const bytes=await blob.arrayBuffer()
     const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')
     return {data:await fileData(blob),sha256}
    }
    if(quality<.9)scale*=Math.min(.86,Math.sqrt(limit/blob.size)*.96)
   }
   throw Error('图片处理失败，请裁剪后重试。')
  }finally{URL.revokeObjectURL(url);c.width=c.height=1}
 }
 async function attach(key,files,paint){
  const s=slot(key),token=++s.token
  // Picking a replacement withdraws the previous picture. A failed
  // replacement must not send an older photo or a caption by itself.
  s.image=null;s.pending=true;s.error='';saveSlot(key,null);paint()
  try{
   if(files.length!==1)throw Error('每条消息可附一张图片。')
   const image=await prepare(files[0])
   if(drafts.get(key)===s&&s.token===token){s.image=image;saveSlot(key,image)}
  }catch(e){
   if(s.token===token)s.error=/[\u4e00-\u9fff]/.test(e.message)?e.message:'无法处理这张图片，请重试。'
  }finally{
   if(drafts.get(key)===s&&s.token===token){s.pending=false;paint()}
  }
 }
 function preview(src){
  if(!src?.startsWith(prefix))return
  viewer?.close()
  const modal=document.createElement('dialog')
  modal.className='photo-viewer';modal.setAttribute('aria-label','图片预览')
  modal.innerHTML='<button type="button" class="pv-close" aria-label="关闭图片">'+icon('X',22)+'</button><div class="pv-stage"><img alt="放大图片" draggable="false" tabindex="0" role="button" aria-pressed="false"></div><div class="pv-bar" aria-label="缩放控制"><button type="button" class="pv-zoom-out" aria-label="缩小">−</button><span class="pv-pct">100%</span><button type="button" class="pv-zoom-in" aria-label="放大">＋</button><button type="button" class="pv-reset" hidden>还原</button></div>'
  const img=modal.querySelector('img'),close=modal.querySelector('.pv-close'),stage=modal.querySelector('.pv-stage')
  const pct=modal.querySelector('.pv-pct'),resetBtn=modal.querySelector('.pv-reset')
  img.src=src;close.onclick=()=>modal.close()
  modal.addEventListener('keydown',e=>e.stopPropagation())
  let scale=1,tx=0,ty=0,lastTap=0,pointers=new Map(),pinchStart=null,panStart=null,moved=false
  const apply=()=>{
   scale=Math.max(1,Math.min(4,scale))
   if(scale<=1.01){scale=1;tx=0;ty=0}
   img.style.transform='translate3d('+tx.toFixed(1)+'px,'+ty.toFixed(1)+'px,0) scale('+scale.toFixed(3)+')'
   const enlarged=scale>1.05
   modal.classList.toggle('natural',enlarged)
   img.setAttribute('aria-pressed',String(enlarged));img.alt=enlarged?'缩回图片':'放大图片'
   pct.textContent=Math.round(scale*100)+'%'
   resetBtn.hidden=!enlarged
  }
  const zoom=(nextScale)=>{
   scale=typeof nextScale==='number'?nextScale:(scale>1.2?1:2.2)
   if(scale<=1){tx=0;ty=0}
   apply()
  }
  modal.querySelector('.pv-zoom-in').onclick=()=>zoom(scale*1.35)
  modal.querySelector('.pv-zoom-out').onclick=()=>zoom(scale/1.35)
  resetBtn.onclick=()=>zoom(1)
  stage.addEventListener('wheel',e=>{
   e.preventDefault();zoom(scale*(e.deltaY<0?1.18:1/1.18))
  },{passive:false})
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
  stage.addEventListener('pointerdown',e=>{
   if(e.target!==img&&e.target!==stage)return
   pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
   moved=false
   if(pointers.size===2){
    const [a,b]=[...pointers.values()]
    pinchStart={d:Math.max(1,dist(a,b)),scale,tx,ty,mx:(a.x+b.x)/2,my:(a.y+b.y)/2}
    panStart=null
   }else if(pointers.size===1&&scale>1.02){
    panStart={x:e.clientX,y:e.clientY,tx,ty}
   }
  })
  stage.addEventListener('pointermove',e=>{
   if(!pointers.has(e.pointerId))return
   pointers.set(e.pointerId,{x:e.clientX,y:e.clientY})
   if(pointers.size===2&&pinchStart){
    const [a,b]=[...pointers.values()]
    const ratio=dist(a,b)/pinchStart.d
    scale=Math.max(1,Math.min(4,pinchStart.scale*ratio))
    tx=pinchStart.tx+((a.x+b.x)/2-pinchStart.mx)
    ty=pinchStart.ty+((a.y+b.y)/2-pinchStart.my)
    moved=true;apply()
   }else if(pointers.size===1&&panStart){
    const dx=e.clientX-panStart.x,dy=e.clientY-panStart.y
    if(Math.abs(dx)>4||Math.abs(dy)>4)moved=true
    tx=panStart.tx+dx;ty=panStart.ty+dy;apply()
   }
  })
  const endPtr=e=>{
   pointers.delete(e.pointerId)
   if(pointers.size<2)pinchStart=null
   if(pointers.size===0)panStart=null
  }
  stage.addEventListener('pointerup',endPtr)
  stage.addEventListener('pointercancel',endPtr)
  img.onkeydown=e=>{
   if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!e.repeat)zoom()}
  }
  modal.onclick=e=>{
   if(moved){moved=false;return}
   if(e.target===img){
    const t=Date.now()
    if(t-lastTap<320){lastTap=0;zoom()}else{lastTap=t;zoom()}
    return
   }
   if(e.target===modal||e.target===stage)modal.close()
  }
  modal.addEventListener('close',()=>{modal.remove();if(viewer===modal){viewer=null;resumeClock()}},{once:true})
  document.body.append(modal);viewer=modal;modal.showModal()
 }
 function bind(root,key,notify){
  const box=root?.querySelector('[data-photo-tools]'),tray=root?.querySelector('[data-photo-tray]')
  if(!box||!tray||box.dataset.bound===key)return
  box.dataset.bound=key
  const input=box.querySelector('input'),choose=box.querySelector('button'),remove=tray.querySelector('.photo-remove')
  const blocked=()=>!root.isConnected||box.hidden||choose.disabled
  box._notify=notify
  const paint=()=>{for(const el of document.querySelectorAll('[data-photo-tools]'))if(el.dataset.bound===key)el._notify?.()}
  const pick=files=>{if(!blocked())attach(key,[...files],paint)}
  choose.onclick=()=>{if(!blocked()){input.value='';input.click()}}
  input.onchange=()=>{if(input.files?.length)pick(input.files);input.value=''}
  remove.onclick=()=>{
   if(remove.disabled)return
   const s=slot(key);s.token++;s.pending=false;s.image=null;s.error='';saveSlot(key,null)
   paint();choose.focus({preventScroll:true})
  }
  tray.querySelector('.photo-preview').onclick=()=>{const v=get(key)?.image;if(v)preview(prefix+v.data)}
  root.onpaste=e=>{
   if(!e.clipboardData?.files?.length||blocked())return
   e.preventDefault();pick(e.clipboardData.files)
  }
  root.ondragover=e=>{
   if(!e.dataTransfer?.types.includes('Files'))return
   e.preventDefault()
   if(!blocked())root.setAttribute('data-photo-hover','')
  }
  root.ondragleave=e=>{if(!root.contains(e.relatedTarget))root.removeAttribute('data-photo-hover')}
  root.ondrop=e=>{
   if(!e.dataTransfer?.files?.length)return
   e.preventDefault();root.removeAttribute('data-photo-hover')
   pick(e.dataTransfer.files)
  }
 }
 function paint(root,key,enabled,locked){
  const box=root?.querySelector('[data-photo-tools]'),tray=root?.querySelector('[data-photo-tray]')
  if(!box||!tray)return
  const s=get(key),photo=s?.image,pending=s?.pending,issue=s?.error
  box.hidden=!enabled
  const choose=box.querySelector('button')
  choose.disabled=locked;choose.setAttribute('aria-label',photo?'更换图片':'添加图片')
  choose.setAttribute('aria-busy',String(!!pending))
  tray.hidden=!enabled||!(photo||pending||issue)
  const remove=tray.querySelector('.photo-remove'),view=tray.querySelector('.photo-preview'),img=view.querySelector('img'),status=tray.querySelector('.photo-status')
  remove.hidden=!(photo||pending||issue);remove.disabled=locked&&!pending
  remove.setAttribute('aria-label',pending?'取消处理图片':photo?'移除图片':'关闭提示')
  view.hidden=!photo
  if(photo&&img.dataset.digest!==photo.sha256){img.src=prefix+photo.data;img.dataset.digest=photo.sha256}
  if(!photo&&img.dataset.digest){img.removeAttribute('src');delete img.dataset.digest}
  const label=pending?'处理图片…':issue||''
  if(status.textContent!==label)status.textContent=label
 }
 function markup(row){
  const p=row?.image
  if(!p||!/^[a-f0-9]{64}$/.test(p.sha256)||!Number.isSafeInteger(p.width)||!Number.isSafeInteger(p.height)||p.width<1||p.width>2048||p.height<1||p.height>2048)return ''
  return '<button type="button" class="photo-received" data-photo-id="'+esc(row.id)+'" data-thread="'+esc(row.thread)+'" data-attempt="'+esc(row.attempt)+'" data-digest="'+p.sha256+'" aria-label="打开消息图片" aria-busy="true"><img loading="lazy" alt="消息图片" width="'+p.width+'" height="'+p.height+'"><span>读取中…</span></button>'
 }
 const watchers=new Set()
 function observe(root,request){
  if(!root?.querySelectorAll)return
  for(const o of watchers)if(!o.root.isConnected||o.root===root){o.io.disconnect();watchers.delete(o)}
  const nodes=[...root.querySelectorAll('[data-photo-id]')].filter(n=>!n.dataset.bound)
  if(!nodes.length)return
  const session=epoch
  async function load(node){
   if(session!==epoch||!node.isConnected)return
   const {photoId:id,thread,attempt,digest}=node.dataset,k=id+':'+digest,slot=node.querySelector('span'),img=node.querySelector('img')
   if(node.dataset.bound)return
   node.dataset.bound='1';node.setAttribute('aria-busy','true')
   try{
    let src=cache.get(k)
    if(!src){
     if(!flights.has(k)){
      const p=request({id,thread,attempt:Number(attempt)}).then(row=>{
       if(session!==epoch||row?.id!==id||row.sha256!==digest||typeof row.data!=='string'||row.data.length>611672||!row.data.startsWith('/9j/'))throw Error('image')
       remember(id,digest,row.data);return prefix+row.data
      }).finally(()=>{if(flights.get(k)===p)flights.delete(k)})
      flights.set(k,p)
     }
     src=await flights.get(k)
    }
    if(session!==epoch||!node.isConnected)return
    img.src=src;slot.hidden=true;node.dataset.ready='1';node.onclick=()=>preview(src)
    node.setAttribute('aria-label','打开消息图片')
   }catch{
    if(session!==epoch||!node.isConnected)return
    slot.textContent='点按重新加载';node.setAttribute('aria-label','重新读取图片')
    node.onclick=()=>{delete node.dataset.bound;load(node)}
   }finally{node.setAttribute('aria-busy','false')}
  }
  if(typeof IntersectionObserver==='undefined'){nodes.forEach(load);return}
  const io=new IntersectionObserver(entries=>{
   for(const e of entries)if(e.isIntersecting){io.unobserve(e.target);load(e.target)}
  },{rootMargin:'120px'})
  watchers.add({root,io});nodes.forEach(n=>io.observe(n))
 }
 return {tools,tray,get,bind,paint,observe,markup,consume,clear,viewing:()=>!!viewer?.open}
})()
