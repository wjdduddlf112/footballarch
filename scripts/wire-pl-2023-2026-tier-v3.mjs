import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
function add(path,needle,replacement){
 const old=readFileSync(path,"utf8");
 assert.equal(old.split(needle).length,2,path+" insertion anchor must be unique");
 assert(!old.includes(replacement),path+" already wired");
 writeFileSync(path,old.replace(needle,replacement));
}
add("scripts/verify-final-pl-source.mjs",'import {createHash} from "node:crypto";','import {createHash} from "node:crypto";\nimport {hasPL2023V3,verifyPL2023V3} from "./verify-pl-2023-2026-tier-v3.mjs";');
add("scripts/verify-final-pl-source.mjs",'else if(hasPL2017V3(s))verifyPL2017V3(s,m,d);','else if(hasPL2017V3(s))verifyPL2017V3(s,m,d);else if(hasPL2023V3(s))verifyPL2023V3(s,m,d);');
add("scripts/deferred-pl-v3-world-source.mjs",'import {readFileSync} from "node:fs";','import {readFileSync} from "node:fs";\nimport {verifiedPL2023WorldSnapshotTiers} from "./verify-pl-2023-2026-tier-v3.mjs";');
add("scripts/deferred-pl-v3-world-source.mjs",'  return out;','  for(const [key,tier] of verifiedPL2023WorldSnapshotTiers()){assert.ok(!out.has(key));out.set(key,tier);}\n  return out;');
