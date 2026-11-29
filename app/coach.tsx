'use client';

import { useEffect, useRef, useState } from 'react';

export type Tip = { target: string; text: string };

export function Coach({ tip, skip }: { tip: Tip; skip: () => void }) {
 const callout=useRef<HTMLDivElement>(null);
 const [box,setBox]=useState<DOMRect>();
 useEffect(()=>{
  const node=callout.current;
  try{if(node?.matches(':popover-open'))node.hidePopover();node?.showPopover?.();}catch{/* use the same fixed overlay on older browsers */}
  const target=document.querySelector<HTMLElement>(tip.target);
  const found=target?.getBoundingClientRect();
  // 下の固定バー（ドック・馬券の購入欄・タブ）に隠れない位置まで動かす。小さい画面（360×740など）では購入欄が高く、出馬表の馬名が隠れていた
  const covered=Math.min(innerHeight,...Array.from(document.querySelectorAll<HTMLElement>('.dock, nav.bottom'),e=>e.getBoundingClientRect().top).filter(t=>t>0));
  if(found&&target&&!target.closest('.dock')&&(found.top<80||found.bottom>covered-12)){
   window.scrollBy({top:found.top-Math.max(80,80+(covered-80-found.height)/2),behavior:'instant' as ScrollBehavior});
  }
  const update=()=>{
   const current=document.querySelector<HTMLElement>(tip.target)?.getBoundingClientRect();
   setBox(last=>last?.x===current?.x&&last?.y===current?.y&&last?.width===current?.width&&last?.height===current?.height?last:current);
  };
  update();
  const tick=window.setInterval(update,140);
  return ()=>{clearInterval(tick);};
 },[tip.target]);
 return <div ref={callout} popover="manual" className="coach-layer">
  {box&&box.width>0&&box.height>0&&<div className="coach-spot" style={{top:box.top-4,left:box.left-4,width:box.width+8,height:box.height+8}}/>}
  <div className={'coach-tip '+(box&&box.bottom>innerHeight*.55?'coach-top':'')} role="status">
   <p>{tip.text}</p><button className="button outline" onClick={skip}>スキップ</button>
  </div>
 </div>;
}
