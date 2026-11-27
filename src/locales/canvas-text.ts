import {englishCopy}from'../i18n.ts';
type Glyph={y:number;x:number;font:number;glyph:number;height:number;color:string};
const cache=new WeakMap<object,{y:number;glyphs:Glyph[];source:string;text:string}[]>();
/** Pure display conversion. Font vectors, runtime variables and simulation stay intact. */
export function authoredLines(symbol:{glyphs:{y:number;x:number;font:number;glyph:number;height:number;color:string}[]},fonts:Record<string,{codes:number[]}>){
 const cached=cache.get(symbol);if(cached)return cached;
 const lines=new Map<number,typeof symbol.glyphs>();for(const glyph of symbol.glyphs){const row=lines.get(glyph.y)??[];row.push(glyph);lines.set(glyph.y,row);}
 const result=[...lines].map(([y,glyphs])=>{const source=glyphs.map(g=>String.fromCharCode(fonts[g.font]?.codes[g.glyph]??63)).join('');return {y,glyphs,source,text:englishCopy(source)};});cache.set(symbol,result);return result;
}
