import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {playerBucket} from '../assets/player-data.mjs';
const cache=new Map(),ready=new Set();
function pin(ref){assert(/^[0-9a-f]{40}$/.test(ref));if(!ready.has(ref)){try{execFileSync('git',['cat-file','-e',ref+'^{commit}'],{stdio:'ignore'});}catch{execFileSync('git',['fetch','--no-tags','--depth=1','origin',ref],{stdio:'inherit'});}assert.equal(execFileSync('git',['rev-parse',ref+'^{commit}'],{encoding:'utf8'}).trim(),ref);ready.add(ref);}}
export function sourceAt(ref,path){assert(/^data\/[a-zA-Z0-9_./-]+\.json$/.test(path)&&!path.includes('..'));pin(ref);const key=ref+':'+path;if(!cache.has(key))cache.set(key,JSON.parse(execFileSync('git',['show',key],{maxBuffer:128*1024*1024})));return cache.get(key);}
export function recordsAt(ref,profile){const p=sourceAt(ref,'data/players/profiles/'+playerBucket(profile.id)+'.json')[profile.id];assert(p,ref+' missing historical profile '+profile.id);assert.equal(p.born,profile.born,profile.id+' historical identity');return p.records;}
