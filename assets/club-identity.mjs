import {normalizeName} from "./archive.mjs";

export function createClubResolver(catalog, registry={}) {
  const aliases=registry.aliasToCanonical||{}, ambiguous=new Set(registry.ambiguousIds||[]), names=new Map();
  const canonical=id=>Object.hasOwn(catalog,id)&&!ambiguous.has(id)?(aliases[id]||id):null;
  for(const [id,c] of Object.entries(catalog)){
    const target=canonical(id);if(!target||!Object.hasOwn(catalog,target))continue;
    for(const label of [id,c.name,c.nameKo,...(c.aliases||[])]){const key=normalizeName(label);if(!key)continue;if(!names.has(key))names.set(key,new Set());names.get(key).add(target);}
  }
  function byLabel(label){const matches=names.get(normalizeName(label));return matches?.size===1?[...matches][0]:null;}
  function idFor(team){
    const id=team?.id, raw=canonical(id);
    const labels=[team?.nameOriginal,team?.name,team?.nameKo].filter(Boolean);
    const matches=new Set(labels.map(byLabel).filter(Boolean));
    if(ambiguous.has(id))return matches.size===1?[...matches][0]:null;
    if(raw){if(matches.size===1&&!matches.has(raw))return [...matches][0];return raw;}
    if(matches.size===1)return [...matches][0];
    return matches.size===0?byLabel(id):null;
  }
  function resolve(team){const id=idFor(team);return id?{...catalog[id],id}:null;}
  function blocked(team,url){const id=idFor(team);return !!url&&!!registry.blockedImages?.[id]?.includes(url);}
  function parts(team){
    const label=team?.name||team?.id;
    if(typeof label!=="string"||!label.includes(" / "))return [team];
    const seen=new Set(),result=[];
    for(const name of label.split(" / ").map(s=>s.trim()).filter(Boolean)){
      const item={id:name,name},key=idFor(item)||"label:"+normalizeName(name);
      if(!seen.has(key)){seen.add(key);result.push(resolve(item)||item);}
    }
    return result.length?result:[team];
  }
  return {idFor,resolve,blocked,parts,isAmbiguous:id=>ambiguous.has(id)};
}
