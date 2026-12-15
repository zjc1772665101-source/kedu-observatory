/* A task-specific engraved knot. Contours are projected Bézier ellipses,
   not a gauge: the calibrated readout is the only depiction of progress.
   Its finite geometry cache stores no IDs, text or private snapshots. */
const Imprint=(()=>{
 const variants=new Map()
 function etch(key){
  if(variants.has(key))return variants.get(key)
  const tau=Math.PI*2,cos=Math.cos,sin=Math.sin
  const twist=key*.69,tilt=.69+.095*cos(twist),spin=-.40+.18*sin(twist)
  const c=cos(tilt),s=sin(tilt),cr=cos(spin),sr=sin(spin)
  const pos=(x,y,z)=>[x*cr-(y*c-z*s)*sr,x*sr+(y*c-z*s)*cr]
  const paths=['','','','']
  const k=.55228475
  for(let i=0;i<60;i++){
   const u=i*tau/60,a=sin(u),b=cos(u),w=sin(u*2+twist)
   const R=70+7*w,r=26+6*cos(3*u+twist),v=.65*sin(2*u+twist)
   const [x,y]=pos(R*b,R*a,22*w+6*sin(u+twist))
   const [p,q]=pos(r*b,r*a,4*cos(u*2+twist))
   const [l,m]=pos(-a*v*r,b*v*r,29-6*w)
   const P=(j,h)=>(124+x+p*j+l*h).toFixed(1)+','+(100+y+q*j+m*h).toFixed(1)
   const hue=i%9===0?3:(a<-.25?0:a<.55?1:2)
   paths[hue]+='M'+P(1,0)+'C'+P(1,k)+' '+P(k,1)+' '+P(0,1)+'S'+P(-1,k)+' '+P(-1,0)+'S'+P(-k,-1)+' '+P(0,-1)+'S'+P(1,-k)+' '+P(1,0)
  }
  const svg='<svg viewBox="0 0 248 200" fill="none" class="imprint" aria-hidden="true" focusable="false">'+paths.map((d,i)=>'<path class="line-'+i+'" d="'+d+'"/>').join('')+'</svg>'
  const impression={svg,paths}
  variants.set(key,impression)
  return impression
 }
 const render=t=>{
  let h=0
  for(let i=0;i<t.id.length;i++)h=(h*31+t.id.charCodeAt(i))&7
  return etch(h).svg
 }
 render.plate=k=>{
  const item=etch(k&7)
  return item.plate||=(item.paths.map(p=>new Path2D(p)))
 }
 return render
})()

