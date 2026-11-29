'use client';

import { useEffect, useRef } from 'react';
import { horsePhotoRegions } from './horse-photo-regions';
import { raceGaitRegions } from './race-gait-regions';
import type { Horse, Silks } from '../lib/game';
import { realLook } from '../lib/real-looks';

export const coats = [
 ['鹿毛','#935535','#633821','#282322'], ['黒鹿毛','#554037','#392721','#211c20'],
 ['青鹿毛','#373640','#25252e','#151418'], ['栗毛','#b56b3e','#874327','#623522'],
 ['芦毛','#a8a9a6','#777978','#545760'], ['白毛','#ece4dc','#b6aba6','#8b8585'],
];
export const caps = ['#f8f7f2','#22232a','#d73c47','#265bd1','#f4d338','#288145','#ed8529','#f288ad'];
const colors = ['#287850','#a93848','#254f9c','#8d49a1','#474653','#cf8940','#e2e9ed'];

export function appearanceOf(horse: Horse) {
 let seed = 2166136261;
 const sourceId = horse.id.startsWith('friend:') ? horse.id.split(':').slice(2).join(':') : horse.id;
 for (const char of sourceId) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
 const roll = (shift: number, count: number) => (seed >>> shift) % count;
 // 実在の馬は名前で毛色・顔・四肢の白を決める（lib/real-looks.ts。セーブ済みの馬も名前で反映）。調教の併走相手（:partner）は除く
 const real = sourceId.endsWith(':partner') ? undefined : realLook(horse.name);
 const requested = real?.coat ?? horse.appearance?.coat ?? roll(1, 6);
 const coatIndex = coats[requested] ? requested : 0;
 const coat = real && real.coatName !== coats[coatIndex][0] ? [real.coatName, ...coats[coatIndex].slice(1)] : coats[coatIndex];
 const silks: Silks = horse.appearance?.silks ?? { body: colors[roll(8, 7)], sleeve: colors[roll(14, 7)], pattern: roll(19, 6), cap: colors[roll(25, 7)] };
 // 写真の番号：芦毛の濃さ（4d 黒っぽい・4w 白い）と尾花栗毛（3f）は別の写真（肖像・レース・走りのコマ・パドック）
 const flaxen = coatIndex === 3 && !!real?.flaxen;
 const photo = coatIndex === 4 && real?.shade ? '4' + real.shade[0] : flaxen ? '3f' : String(coatIndex);
 return { coat, coatIndex, photo, flaxen, silks, blaze: real?.face ?? horse.appearance?.blaze ?? roll(5, 4), hood: horse.appearance?.hood ?? (roll(11, 4) === 0 ? silks.body : ''),
  faceFixed: real?.face !== undefined, legs: real?.legs };
}

type Look = ReturnType<typeof appearanceOf>;
export type HorseView = 'portrait' | 'charge' | 'side' | 'side2' | 'front' | 'rear';
type RGB = [number, number, number];
export type Region = [left: number, top: number, right: number, bottom: number];
export type LegLine = [coronetX: number, coronetY: number, kneeX: number, kneeY: number, width: number];
export type PhotoRegions = { cap?: Region; silks?: Region; saddle?: Region; hood?: Region; blaze?: Region; legs?: LegLine[] };

const pictures = new Map<string, Promise<HTMLImageElement>>();
const readyPictures = new Map<string, HTMLImageElement>();

function photoPath(view: HorseView, look: Pick<Look, 'photo'>) {
 return '/horses/' + view + '-' + look.photo + '.webp';
}

function loadPicture(path: string) {
 const cached = pictures.get(path);
 if (cached) return cached;
 const image = new Image();
 const loading = new Promise<HTMLImageElement>((resolve, reject) => {
  image.onload = () => { readyPictures.set(path,image); resolve(image); };
  image.onerror = () => { pictures.delete(path); reject(new Error('Horse image unavailable')); };
  image.src = path;
 });
 pictures.set(path, loading);
 return loading;
}

function rgb(color: string): RGB {
 const value = Number.parseInt(color.slice(1), 16);
 return [(value>>16)&255,(value>>8)&255,value&255];
}
const clamp = (value: number, lo = 0, hi = 1) => Math.max(lo,Math.min(hi,value));
const inRegion = (x: number, y: number, region?: Region): region is Region =>
 !!region && x >= region[0] && y >= region[1] && x <= region[2] && y <= region[3];

function tint(ctx: CanvasRenderingContext2D, width: number, height: number, marks: PhotoRegions, look: Look, cap: string, view: HorseView) {
 if (!marks.cap && !marks.silks && !marks.hood && !marks.blaze) return;
 const top = Math.floor(Math.min(marks.cap?.[1] ?? 1,marks.silks?.[1] ?? 1,marks.hood?.[1] ?? 1,marks.blaze?.[1] ?? 1) * height);
 const bottom = Math.ceil(Math.max(marks.cap?.[3] ?? 0,marks.silks?.[3] ?? 0,marks.hood?.[3] ?? 0,marks.blaze?.[3] ?? 0) * height);
 if(bottom<=top)return;
 const image = ctx.getImageData(0,top,width,bottom-top);
 const data = image.data;
 const main = rgb(look.silks.body);
 const sleeve = rgb(look.silks.sleeve);
 const helmet = rgb(cap);
 const hood = look.hood ? rgb(look.hood) : undefined;
 const pale: RGB = [234,225,212];
 const coatRgb = rgb(look.coat[1]);
 const coatLuma = coatRgb[0]*0.21+coatRgb[1]*0.72+coatRgb[2]*0.07;
 const erasable = look.coatIndex<4;
 for (let y=0;y<image.height;y++) for (let x=0;x<width;x++) {
  const i=(y*width+x)*4;
  if (data[i+3]<32) continue;
  const u=x/width, v=(y+top)/height;
  const [r,g,b]=[data[i],data[i+1],data[i+2]];
  const luma = r*0.21+g*0.72+b*0.07;
  const green = Math.min(g-r*1.03,g-b*1.05);
  // Portraits include a background, so keep face changes inside the diagonal forehead.
  const face = view!=='portrait' || (
   u < 0.748+(v-0.139)*0.40 && u > 0.733+(v-0.139)*0.22
  );
  let mix=0;
  let color: RGB = main;
  if (inRegion(u,v,marks.cap) && green>3) {
   color=helmet;
   mix=clamp((green-3)/17);
  } else if (inRegion(u,v,marks.silks) && green>4) {
   const [left,upper,right,lower]=marks.silks;
   const sx=(u-left)/(right-left), sy=(v-upper)/(lower-upper);
   const pattern=look.silks.pattern;
   const stripe = pattern===0 ? Math.abs(sx-0.4)<0.08 : pattern===1 ? Math.abs(sy-sx)<0.12 :
    pattern===2 ? Math.abs(sy-0.35-Math.abs(sx-0.5)*0.6)<0.08 : pattern===3 ? Math.abs(sy-0.52)<0.1 :
    pattern===5 && Math.hypot(sx-0.45,sy-0.43)<0.16;
   color = sx>0.76 || stripe ? sleeve : main;
   mix=clamp((green-4)/16);
  } else if (face && hood && inRegion(u,v,marks.hood) && luma>37 && luma<195) {
   const [left,upper,right,lower]=marks.hood;
   const nx=(u-(left+right)/2)*2/(right-left), ny=(v-(upper+lower)/2)*2/(lower-upper);
   mix=clamp((1-Math.hypot(nx,ny))*3)*0.54;
   color=hood;
  }
  // 実在の馬：写真にもともとある顔の白を毛色でならしてから、本当の白斑を描く
  if (face && look.faceFixed && erasable && inRegion(u,v,marks.blaze) && luma>coatLuma+55) {
   color=coatRgb;mix=clamp((luma-coatLuma-55)/40)*0.9;
  }
  if (face && look.blaze && inRegion(u,v,marks.blaze) && luma>42) {
   const [left,upper,right,lower]=marks.blaze;
   const nx=(u-left)/(right-left)-0.5;
   const ny=(v-upper)/(lower-upper);
   const breadth=[0,0.19,0.20,0.34][look.blaze] ?? 0.19;
   const length=look.blaze===1?0.38:0.92;
   const edge=Math.min((breadth-Math.abs(nx-(ny-0.4)*0.14))*11,ny*12,(length-ny)*10);
   if(edge>0) {color=pale;mix=clamp(edge)*0.62;}
  }
  if(mix<=0)continue;
  if(color===coatRgb){for(let channel=0;channel<3;channel++)data[i+channel]=data[i+channel]*(1-mix)+clamp(coatRgb[channel]*(0.55+luma/420),0,255)*mix;continue;}
  // Apply color to the photographed material while retaining its shadows and highlights.
  const light=color===pale ? 0.46+luma/430 : 0.23+luma/125;
  for(let channel=0;channel<3;channel++) {
   const target=clamp(color[channel]*light+Math.max(0,luma-155)*0.35,0,255);
   data[i+channel]=data[i+channel]*(1-mix)+target*mix;
  }
 }
 ctx.putImageData(image,0,top);
}

function paintPhoto(ctx: CanvasRenderingContext2D, image: HTMLImageElement, view: HorseView, look: Look, width: number, height: number, cap: string) {
 ctx.drawImage(image,0,0,width,height);
 const marks=horsePhotoRegions[view]?.[look.coatIndex];
 if (marks) tint(ctx,width,height,marks,look,cap,view);
 if (marks?.legs && look.legs) paintLegs(ctx,width,height,marks.legs,look,view);
}

/** 四肢の白の長さ（蹄冠→膝の線上の割合）：小白・白（球節まで）・長白 */
const LEG_WHITE = [0,0.14,0.34,0.68];
/**
 * 実在の馬の四肢：決まっている脚だけ、写真の白をならしてから本当の白を描く（未確認の脚は写真のまま）。
 * 鹿毛・黒鹿毛・青鹿毛の脚は黒、栗毛は毛色でならす。芦毛・白毛はならさない
 */
function paintLegs(ctx: CanvasRenderingContext2D, width: number, height: number, lines: LegLine[], look: Look, view: HorseView) {
 const points: RGB = look.coatIndex===3 ? rgb(look.coat[2]) : [38,31,29];
 const pointLuma = points[0]*0.21+points[1]*0.72+points[2]*0.07;
 const pale: RGB = [238,232,222];
 lines.forEach((line,leg)=>{
  const code=look.legs?.[leg];
  if(code===undefined||!line[4])return;
  const [cx,cy,kx,ky]=[line[0]*width,line[1]*height,line[2]*width,line[3]*height];
  const r=line[4]*width, vx=kx-cx, vy=ky-cy, len=Math.hypot(vx,vy);
  if(len<1)return;
  const x0=Math.max(0,Math.floor(Math.min(cx,kx)-r*2)), x1=Math.min(width,Math.ceil(Math.max(cx,kx)+r*2));
  const y0=Math.max(0,Math.floor(Math.min(cy,ky)-r*2)), y1=Math.min(height,Math.ceil(Math.max(cy,ky)+r*2));
  if(x1<=x0||y1<=y0)return;
  const image=ctx.getImageData(x0,y0,x1-x0,y1-y0), data=image.data;
  const top=LEG_WHITE[code]??0;
  for(let y=0;y<image.height;y++)for(let x=0;x<image.width;x++){
   const i=(y*image.width+x)*4;
   if(data[i+3]<100)continue;
   const px=x+x0-cx, py=y+y0-cy;
   const t=(px*vx+py*vy)/(len*len), d=Math.abs(px*vy-py*vx)/len;
   if(t<-0.07||t>0.8||d>r)continue;
   const [red,green,blue]=[data[i],data[i+1],data[i+2]];
   if(view==='portrait'&&green-Math.max(red,blue)>8)continue; // 芝生
   const luma=red*0.21+green*0.72+blue*0.07;
   const side=clamp((r-d)/(r*0.35));
   // 白の上端は少し波打たせて、塗ったように見せない
   const edge=top+Math.sin(d/r*5+leg)*0.02;
   let target: RGB|undefined, mix=0;
   if(code>0&&t<=edge){target=pale.map(c=>clamp(c*(0.8+luma/900),0,255)) as RGB;mix=clamp((edge-t)*16)*side*0.93;}
   else if(look.coatIndex<4&&luma>pointLuma+45){target=points.map(c=>clamp(c*(0.62+luma/380),0,255)) as RGB;mix=clamp((luma-pointLuma-45)/50)*side*0.88;}
   if(!target||mix<=0)continue;
   for(let c=0;c<3;c++)data[i+c]=data[i+c]*(1-mix)+target[c]*mix;
  }
  ctx.putImageData(image,x0,y0);
 });
}

export function preloadRaceHorses(looks: Look[]) {
 const views: HorseView[] = ['side','side2','front','charge','rear'];
 const photos = [...new Set(looks.map(look=>look.photo))];
 return Promise.allSettled([loadPicture('/racehorse.webp'),...views.flatMap(view=>photos.map(photo=>loadPicture(photoPath(view,{photo}))))]);
}

const gaitPath=(photo:string)=>'/horses/gait-'+photo+'.webp';
/** 走りのコマ（写真の番号 look.photo で読む） */
export function preloadRaceGait(photos:string[]) {
 return Promise.allSettled([...new Set(photos)].map(photo=>loadPicture(gaitPath(photo))));
}

export function raceHorsePhoto(view: HorseView | number, look: Look, cap: string) {
 const image=readyPictures.get(typeof view==='number'?gaitPath(look.photo):photoPath(view,look));
 if(!image)return;
 const canvas=document.createElement('canvas');
 canvas.width=224;
 canvas.height=156;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)return;
 if(typeof view==='number'){
  const w=image.naturalWidth/4,h=image.naturalHeight/2;
  ctx.drawImage(image,view%4*w,Math.floor(view/4)*h,w,h,0,0,canvas.width,canvas.height);
  const marks=raceGaitRegions[view];
  if(marks)tint(ctx,canvas.width,canvas.height,marks,look,cap,'side');
  if(marks?.legs&&look.legs)paintLegs(ctx,canvas.width,canvas.height,marks.legs,look,'side');
 }else paintPhoto(ctx,image,view,look,canvas.width,canvas.height,cap);
 return canvas;
}

export function raceHorseFallback(look: Look) {
 return readyPictures.get(photoPath('side',look)) ?? readyPictures.get('/racehorse.webp');
}

export function saddleOf(view: HorseView|number, look: Look): Region | undefined {
 return typeof view==='number'?raceGaitRegions[view]?.saddle:horsePhotoRegions[view]?.[look.coatIndex]?.saddle;
}

export function HorsePortrait({ horse, className = '', view = 'portrait', detail = false }: {
 horse: Horse; className?: string; view?: 'portrait' | 'charge'; detail?: boolean;
}) {
 const ref=useRef<HTMLCanvasElement>(null);
 const look=appearanceOf(horse);
 const path=photoPath(view,look);
 useEffect(()=>{
  const canvas=ref.current;
  if(!canvas)return;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)return;
  let current=true;
  void loadPicture(path).then(image=>{
   if(!current)return;
   const fullSize=detail || view==='charge';
   canvas.width=fullSize?image.naturalWidth:180;
   canvas.height=fullSize?image.naturalHeight:120;
   const appearance=appearanceOf(horse);
   paintPhoto(ctx,image,view,appearance,canvas.width,canvas.height,appearance.silks.cap);
   canvas.dataset.ready='true';
  }).catch(()=>{});
  return ()=>{current=false;delete canvas.dataset.ready;};
 },[horse,path,view,detail]);
 return <canvas ref={ref} width={480} height={320} className={className} role="img"
  style={{backgroundImage:'url('+path+')'}}
  aria-label={horse.name+'（'+look.coat[0]+'）'}/>;
}
