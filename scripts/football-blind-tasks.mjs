// Create blind research tasks without existing tiers/ranks or prior assessment rationale.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const [competition,season,recognitionPath]=process.argv.slice(2);
if(!['laliga','premierleague','seriea','bundesliga','ligue1','ucl','uel','uecl'].includes(competition)||!/^\d{4}-\d{2}$/.test(season||''))throw Error('Usage: node scripts/football-blind-tasks.mjs COMPETITION YYYY-YY [RECOGNITION.json]');
const year=+season.slice(0,4);if((year+1)%100!==+season.slice(-2))throw Error('Invalid season');
const file='data/'+competition+'-'+season+'.json';
const data=JSON.parse(fs.readFileSync(file,'utf8'));
if(data.meta.leagueId!==competition||data.meta.season!==season)throw Error('Scope mismatch');
const seasons=[0,1,2].map(i=>(year-i)+'-'+String((year-i+1)%100).padStart(2,'0'));
const registry=recognitionPath?JSON.parse(fs.readFileSync(recognitionPath,'utf8')):{players:{},sources:{}};
if(recognitionPath&&(registry.competition!==competition||registry.season!==season))throw Error('Recognition scope mismatch');
const weights={performance:.30,positionStats:.25,tacticalImpact:.20,contemporaryReview:.15,consistency:.10};
const roleRubric={
  "GK": [
    "shot-stopping and difficult saves",
    "errors, handling and positioning",
    "distribution and area command",
    "availability; goals conceded only with defensive context"
  ],
  "CB": [
    "duels, aerial ability and defending space",
    "positioning and anticipation",
    "progression and build-up",
    "errors and defensive partner context"
  ],
  "LB": [
    "one-on-one defending and recovery",
    "overlap/underlap and crossing",
    "progression and width",
    "availability and tactical balance"
  ],
  "RB": [
    "one-on-one defending and recovery",
    "overlap/underlap and crossing",
    "progression and width",
    "availability and tactical balance"
  ],
  "DM": [
    "screening and interceptions",
    "positional discipline and transition protection",
    "ball retention and first-phase passing",
    "press resistance and role context"
  ],
  "CM": [
    "progression and chance construction",
    "press resistance and ball retention",
    "defensive work and spatial control",
    "tempo and availability"
  ],
  "CAM": [
    "chance creation and final-third decisions",
    "movement between lines and link-up",
    "goal threat and set-piece role",
    "consistency and tactical freedom"
  ],
  "LW": [
    "chance creation, dribbling and ball progression",
    "scoring threat relative to role",
    "off-ball runs and defensive work",
    "width or inside-forward role"
  ],
  "RW": [
    "chance creation, dribbling and ball progression",
    "scoring threat relative to role",
    "off-ball runs and defensive work",
    "width or inside-forward role"
  ],
  "ST": [
    "finishing and goals relative to chances/playing time",
    "movement and link-up",
    "chance creation and defensive work",
    "penalty role and teammate/service context"
  ]
};
const ids=new Set(data.players.map(p=>p.id));
if(ids.size!==data.players.length||Object.keys(registry.players).some(id=>!ids.has(id)))throw Error('Candidate identity mismatch');
const tasks=data.players.map(p=>{
 const entry=registry.players[p.id];
 if(entry&&entry.name!==(p.nameOriginal||p.name)&&entry.name!==p.name)throw Error('Recognition name mismatch: '+p.id);
 return {id:p.id,name:p.nameOriginal||p.name,born:p.born??null,club:p.clubNameOriginal||p.club,positionNomination:p.position,positionVerified:false,roleEvidencePrompts:roleRubric[p.position]||[],seasonTasks:seasons.map((s,i)=>({season:s,weight:[.6,.3,.1][i],criteria:weights,recognitionHints:(entry?.signals||[]).filter(x=>x.season===s).map(x=>({...x,source:registry.sources[x.source]})),status:'research_required'}))};
});
// Deterministic ID order, not archive ranking order.
tasks.sort((a,b)=>a.id.localeCompare(b.id));
const output={competition,season,baselineCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),baselineDataBlob:execFileSync('git',['hash-object',file],{encoding:'utf8'}).trim(),mode:'blind_research_tasks',sourceCoverage:{positiveRecognitionPlayers:tasks.filter(t=>t.seasonTasks.some(s=>s.recognitionHints.length)).length,total:tasks.length},instructions:['Verify identity, actual club and predominant position in each season before judging. Existing target position is only a research hint.','Use sources specific to the season and competition. Separate league play from all-competition honors.','No source or award absence implies a zero or low grade. Do not make up scores.','Use position-specific records, contemporary match reports and season reviews. Avoid later career achievements and team trophies as direct scoring bonuses.','For each criterion record source, originating publication, relevant excerpt, rationale and uncertainty. Distinguish reprints from independent evidence.','Do not read archive tier/rank or use other evaluator output as reference. Research candidate omissions independently; this list is not proof of completeness.','Use a separate evidence-backed independent reference reviewer; do not publish final tiers from this task file.'],tasks};
console.log(JSON.stringify(output,null,2));
