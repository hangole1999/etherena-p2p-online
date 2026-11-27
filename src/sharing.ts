import {tr} from './i18n.ts';
export function mountSharing(){
 document.querySelector<HTMLButtonElement>('#share-game')?.addEventListener('click',()=>{
  window.dispatchEvent(new Event('blur'));
  const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const dialog=document.createElement('dialog');dialog.className='arena-language-dialog';
  const heading=document.createElement('h2');heading.textContent=tr('게임 공유');
  const input=document.createElement('input');input.value=new URL(location.pathname,location.origin).href;input.readOnly=true;input.setAttribute('aria-label',tr('초대 링크'));input.style.cssText='box-sizing:border-box;width:100%;padding:12px;margin:12px 0';input.onclick=()=>input.select();
  const close=document.createElement('button');close.textContent='×';close.setAttribute('aria-label',tr('닫기'));close.onclick=()=>dialog.close();
  const copy=document.createElement('button');copy.textContent=tr('링크 복사');copy.onclick=()=>{void navigator.clipboard.writeText(input.value).then(()=>input.select(),()=>input.select());};
  const native=document.createElement('button');native.textContent=tr('공유');native.hidden=!navigator.share;native.onclick=()=>{void navigator.share({title:'Etherena',url:input.value}).catch(()=>{});};
  dialog.append(close,heading,input,copy,native);document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();opener?.focus();},{once:true});dialog.showModal();
 });
}
