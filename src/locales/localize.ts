import ru from './ru.json' with {type:'json'};
import uz from './uz.json' with {type:'json'};
import hi from './hi.json' with {type:'json'};
import id from './id.json' with {type:'json'};
import vi from './vi.json' with {type:'json'};
import it from './it.json' with {type:'json'};
import tr from './tr.json' with {type:'json'};
import ko from './ko.json' with {type:'json'};
import ja from './ja.json' with {type:'json'};
import hans from './zh-Hans.json' with {type:'json'};
import hant from './zh-Hant.json' with {type:'json'};
import es from './es.json' with {type:'json'};
import fr from './fr.json' with {type:'json'};
import de from './de.json' with {type:'json'};
import pt from './pt-BR.json' with {type:'json'};
import type {Lang} from '../languages.ts';
export const packs: Partial<Record<Lang, Record<string,string>>> = {ko,ja,'zh-Hans':hans,'zh-Hant':hant,es,fr,de,'pt-BR':pt,ru,uz,hi,id,vi,it,tr};
const escape = (s:string) => s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const compiled = new Map<Lang, {re:RegExp; ids:number[]; value:string}[]>();
/** Only authored English templates enter here; captured names/values are restored once. */
export function localizeEnglish(text:string, language:Lang):string {
  const pack=packs[language]; if(!pack) return text;
  if(Object.hasOwn(pack,text)) return (text.match(/^\s*/)?.[0]??'')+pack[text]+(text.match(/\s*$/)?.[0]??'');
  let templates=compiled.get(language);
  if(!templates){
    templates=Object.entries(pack).filter(([key])=>/__BD\d+__/.test(key)).sort(([a],[b])=>b.length-a.length).map(([key,value])=>{
      const ids:number[]=[];
      const parts=key.split(/(__BD\d+__)/g).map(part=>{
        const m=/^__BD(\d+)__$/.exec(part);if(!m)return escape(part);
        ids.push(Number(m[1]));return '(.+?)';
      });
      return {re:new RegExp('^'+parts.join('')+'$','s'),ids,value};
    });compiled.set(language,templates);
  }
  for(const {re,ids,value} of templates){const match=re.exec(text);if(match){const values=new Map(ids.map((id,i)=>[id,match[i+1]]));return value.replace(/__BD(\d+)__/g,(token,n)=>values.get(Number(n))??token);}}
  return text;
}
/** Trusted static rule/privacy markup: translate text, never tags or attributes. */
export function localizeMarkup(html:string,language:Lang):string {
  return html.replace(/>([^<>]+)</g,(_,text:string)=>'>'+localizeEnglish(text,language).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]!))+'<');
}
