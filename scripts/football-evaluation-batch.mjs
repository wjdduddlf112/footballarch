// Batch runner: one isolated Node process per league-season, no API keys.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const [competition, start, end=start, outDir='evaluation-output', evidenceDir] = process.argv.slice(2);
const allowed=['laliga','premierleague','seriea','bundesliga','ligue1','ucl','uel','uecl'];
function year(s) {
  const m=/^(\d{4})-(\d{2})$/.exec(s||'');
  if (!m || Number(m[2])!==(Number(m[1])+1)%100) throw Error('Invalid season: '+s);
  return Number(m[1]);
}
if(!allowed.includes(competition)) throw Error('Usage: node scripts/football-evaluation-batch.mjs COMPETITION START [END] [OUTPUT_DIR] [EVIDENCE_DIR]');
const lo=year(start),hi=year(end);
if(lo<1999||hi>2025||lo>hi) throw Error('Scope must be within 1999-00 to 2025-26');
const output=path.resolve(outDir);
const dataDir=path.resolve('data');
if(output===dataDir||output.startsWith(dataDir+path.sep)) throw Error('Output must not be inside production data/');
fs.mkdirSync(output,{recursive:true});
const results=[];
for(let y=lo;y<=hi;y++){
  const season=y+'-'+String((y+1)%100).padStart(2,'0');
  const stem=competition+'-'+season;
  const file='data/'+stem+'.json';
  const dest=path.join(output,stem+'.json');
  if(fs.existsSync(dest)) throw Error('Output already exists; use a fresh output directory: '+dest);
  if(!fs.existsSync(file)){results.push({competition,season,status:'not_available'});continue;}
  const args=['scripts/football-evaluation.mjs',competition,season];
  if(evidenceDir){const e=path.join(evidenceDir,stem+'.json');if(fs.existsSync(e))args.push(e);}
  const run=spawnSync(process.execPath,args,{encoding:'utf8',maxBuffer:64*1024*1024});
  if(run.status!==0){results.push({competition,season,status:'failed',error:(run.error?.message||run.stderr||'Unknown error').slice(0,3000)});continue;}
  try{
    const report=JSON.parse(run.stdout);
    if(report.competition!==competition||report.season!==season)throw Error('Unexpected report scope');
    fs.writeFileSync(dest,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
    results.push({competition,season,status:report.counts.held?'diagnostic_held':'supplied_evidence_scored_not_verified',...report.counts,report:path.basename(dest)});
  }catch(e){results.push({competition,season,status:'failed',error:String(e)});}
}
const summary={competition,start,end,mode:'read_only_no_independent_completion_claim',results};
fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(summary,null,2));
if(results.some(r=>r.status==='failed'))process.exitCode=1;
