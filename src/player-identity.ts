export const hasPlayerAccount=()=>false;
export const playerNickname=(guest:string)=>guest;
export const identitySignalBase=(base:string)=>base;
export const acceptPlayerIdentities=(_packet:unknown)=>false;
export const clearPlayerIdentities=()=>{};
export const playerName=(name:string,_id?:string|number)=>name;
export const selfPlayerName=(name:string)=>name;
