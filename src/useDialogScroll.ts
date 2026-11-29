import {useEffect} from 'react';

// A single scrolling surface, including when a mobile keyboard shrinks the viewport.
export function useDialogScroll(open:boolean){
 useEffect(()=>{
  if(!open)return;
  const y=window.scrollY,x=window.scrollX,body=document.body,root=document.documentElement;
  const previous={position:body.style.position,top:body.style.top,width:body.style.width,overflow:body.style.overflow};
  Object.assign(body.style,{position:'fixed',top:`-${y}px`,width:'100%',overflow:'hidden'});
  const viewport=window.visualViewport;
  const resize=()=>{
   root.style.setProperty('--dialog-height',`${viewport?.height??window.innerHeight}px`);
   root.style.setProperty('--dialog-top',`${viewport?.offsetTop??0}px`);
  };
  resize();viewport?.addEventListener('resize',resize);viewport?.addEventListener('scroll',resize);window.addEventListener('resize',resize);
  return()=>{
   viewport?.removeEventListener('resize',resize);viewport?.removeEventListener('scroll',resize);window.removeEventListener('resize',resize);
   Object.assign(body.style,previous);root.style.removeProperty('--dialog-height');root.style.removeProperty('--dialog-top');
   window.scrollTo(x,y);
  };
 },[open]);
}
