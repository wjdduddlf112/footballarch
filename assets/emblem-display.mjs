// Presentation-only white matte removal. Source images and credit records are unchanged.
export function whiteEdgeMask(pixels,w,h) {
  if(w<3||h<3||pixels.length!==w*h*4)return null;
  const white=(i)=>{const p=i*4,r=pixels[p],g=pixels[p+1],b=pixels[p+2];return pixels[p+3]>=245&&Math.min(r,g,b)>=235&&Math.max(r,g,b)-Math.min(r,g,b)<=20;};
  if([0,w-1,(h-1)*w,w*h-1].filter(white).length<3)return null;
  let border=0,whiteBorder=0;
  const queue=new Int32Array(w*h),seen=new Uint8Array(w*h);
  let tail=0,head=0;
  const enqueue=i=>{if(!seen[i]&&white(i)){seen[i]=1;queue[tail++]=i;}};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(!x||!y||x===w-1||y===h-1){const i=y*w+x;border++;if(white(i)){whiteBorder++;enqueue(i);}}
  if(whiteBorder/border<.65)return null;
  while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);if(x)enqueue(i-1);if(x<w-1)enqueue(i+1);if(y)enqueue(i-w);if(y<h-1)enqueue(i+w);}
  if(tail===0||tail>=w*h*.98)return null;
  return seen;
}

const selector="img.archive-crest,img.competition-logo,img.cup-symbol";
const masks=new Map();
const limit=768;
function clearMask(img){img.classList.remove("archive-white-matte");img.style.removeProperty("--archive-emblem-mask");}
function renderMask(img){
  if(!img.naturalWidth||!img.naturalHeight)return null;
  const scale=Math.min(1,256/Math.max(img.naturalWidth,img.naturalHeight));
  const w=Math.max(1,Math.round(img.naturalWidth*scale)),h=Math.max(1,Math.round(img.naturalHeight*scale));
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return null;
  ctx.drawImage(img,0,0,w,h);
  const source=ctx.getImageData(0,0,w,h);
  const mask=whiteEdgeMask(source.data,w,h);if(!mask)return null;
  const out=ctx.createImageData(w,h);
  for(let i=0;i<mask.length;i++){const p=i*4;out.data[p]=out.data[p+1]=out.data[p+2]=255;out.data[p+3]=mask[i]?0:255;}
  ctx.putImageData(out,0,0);
  return canvas.toDataURL("image/png");
}
function apply(img){
  if(!img.matches?.(selector)||!img.complete||!img.naturalWidth)return;
  const src=img.currentSrc||img.src;if(!src)return;
  if(img.dataset.archiveMatteSrc===src)return;
  clearMask(img);img.dataset.archiveMatteSrc=src;
  // Reading a cross-origin image without CORS is not possible; retain the original.
  if(new URL(src,location.href).origin!==location.origin)return;
  let mask=masks.get(src);
  if(!masks.has(src)){
    try{mask=renderMask(img);}catch{mask=null;}
    if(masks.size>=limit)masks.delete(masks.keys().next().value);
    masks.set(src,mask);
  }
  if(mask){img.style.setProperty("--archive-emblem-mask",'url("'+mask+'")');img.classList.add("archive-white-matte");}
}
if(typeof document!=="undefined"){
  document.addEventListener("load",e=>apply(e.target),true);
  document.addEventListener("error",e=>{const img=e.target;if(img.matches?.(selector)){clearMask(img);delete img.dataset.archiveMatteSrc;}},true);
  const scan=()=>document.querySelectorAll(selector).forEach(apply);
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",scan,{once:true});else scan();
}
