import {createTranslator,detectLang,type Lang}from'./dom-i18n.ts';
import {EN,PATTERNS}from'./locales/source.ts';
import {localizeEnglish,packs}from'./locales/localize.ts';
import {LANGUAGES}from'./languages.ts';
const KEY='etherena-language';let saved:unknown=null;try{saved=localStorage.getItem(KEY);}catch{}
const browser=typeof navigator==='undefined'?[]:navigator.languages?.length?navigator.languages:[navigator.language??''];
export const lang:Lang=detectLang(saved,browser,typeof location==='undefined'?'':location.search);
export const englishCopy=(text:string,language:Lang=lang)=>localizeEnglish(text,language);
export function translatorFor(language:Lang){
 const dictionary={...(packs[language]??{}),...Object.fromEntries(Object.entries(EN).map(([k,v])=>[k,language==='ko'?k:localizeEnglish(v,language)]))};
 return createTranslator(dictionary,language==='ko'?[]:PATTERNS,s=>localizeEnglish(s,language),language);
}
const translator=translatorFor(lang);export const tr=(text:string)=>translator.tr(text);
export function startI18n(){translator.start();}
export function chooseLanguage(next:Lang){if(!Object.hasOwn(LANGUAGES,next))return;try{localStorage.setItem(KEY,next);}catch{}const url=new URL(location.href);url.searchParams.set('lang',next);location.replace(url.href);}
export function mountLanguageSwitch(host:Element|null){
 if(!host)return;const button=document.createElement('button');button.type='button';button.id='language-switch';button.setAttribute('translate','no');button.lang=lang;button.textContent=LANGUAGES[lang];button.setAttribute('aria-haspopup','dialog');
 button.addEventListener('click',()=>{
  const dialog=document.createElement('dialog');dialog.className='arena-language-dialog';dialog.setAttribute('aria-label',englishCopy('Language'));dialog.setAttribute('translate','no');
  dialog.innerHTML=`<button type="button" data-close aria-label="${tr('닫기')}">×</button><h2>${englishCopy('Language')}</h2><div role="group">${Object.entries(LANGUAGES).map(([id,name])=>`<button type="button" data-language="${id}" lang="${id}" aria-pressed="${id===lang}">${name}</button>`).join('')}</div>`;
  dialog.addEventListener('click',event=>{const target=(event.target as Element).closest<HTMLElement>('button');if(target?.hasAttribute('data-close'))dialog.close();else if(target?.dataset.language)chooseLanguage(target.dataset.language as Lang);});
  dialog.addEventListener('close',()=>{dialog.remove();button.focus();});document.body.append(dialog);dialog.showModal();
 });host.append(button);
}
