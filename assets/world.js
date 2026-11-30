(function(){
"use strict";
const $=id=>document.getElementById(id);
const positions=["GK","CB","LB","RB","DM","CM","CAM","LW","RW","ST"];
const q=new URLSearchParams(location.search);
const escape=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let db, season, tab=q.get("view")==="xi"?"xi":"class", position="ALL";
const content=$("world-content"),status=$("world-status");
const empty=(title,note)=>'<div class="world-empty"><strong>'+escape(title)+'</strong><span>'+escape(note)+'</span></div>';
const table=(headers,rows)=>'<div class="table-scroll"><table class="datagrid"><thead><tr>'+headers.map(h=>'<th scope="col">'+escape(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
const labels={not_started:"평가 예정",draft_unapproved:"DRAFT · 미승인",approved:"APPROVED",published_review:"시즌 평가 반영",evidence_pending:"검증 대기"};
const player=id=>db.players[id]||{};
const name=id=>{const p=player(id);return '<strong>'+escape(p.nameKo||p.nameOriginal||id)+'</strong><span class="world-player-original">'+escape(p.nameOriginal)+'</span>'};
const rankRows=s=>(db.seasons[s]?.worldClass?.rankings||[]);
function setStatus(s){status.textContent=labels[s]||"검증 대기";}
function syncUrl(){const p=new URLSearchParams({season,view:tab});history.replaceState(null,"",location.pathname+"?"+p);}
function drawWorld(){
 const data=db.seasons[season], wc=data.worldClass, xi=data.bestXi;
 $("world-heading").textContent=(tab==="class"?"World Class":"Best XI")+" / "+season.replace("-","–");
 $("world-subtitle").textContent=tab==="class"?"해당 단일 시즌 개인 활약 · 세계 기준 티어 · 포지션별 평가":"해당 시즌 개인 활약 및 전술적 적합성 · 11명";
 document.querySelectorAll("[data-world-tab]").forEach(b=>{const active=b.dataset.worldTab===tab;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));});
 setStatus(tab==="class"?wc.status:xi.status);
 if(tab==="class"){
   const all=rankRows(season);
   const filters='<div class="world-filter" aria-label="포지션 필터">'+["ALL",...positions].map(p=>'<button type="button" class="pill '+(p===position?"active":"")+'" aria-pressed="'+(p===position)+'" data-world-pos="'+p+'">'+p+'</button>').join("")+'</div>';
   const coverage=data.reviewCoverage;
   const assessmentNote=coverage?'<p class="world-note">후보 '+escape(coverage.gradedCount)+'명 평가 · 시즌 기록 기반 B권 추정 '+escape(coverage.estimatedCount)+'명 · <a href="./data/world-candidate-ratings.json.gz" download>전체 후보 티어 다운로드 (JSON.GZ)</a></p>':"";
   let body=assessmentNote+filters;
   const groups=(position==="ALL"?positions:[position]).map(p=>({p,rows:all.filter(v=>v.position===p).sort((a,b)=>a.rank-b.rank)})).filter(g=>g.rows.length);
   if(!groups.length)body+=empty(wc.status==="not_started"?"World Class 평가 예정":"선정 기록 없음",wc.status==="not_started"?"선수 검증 완료 후 세계 랭킹을 등록합니다.":"현재 필터에 해당하는 선수가 없습니다.");
   else for(const g of groups)body+='<section class="world-group"><h3>'+g.p+' · '+g.rows.length+'명</h3>'+table([wc.status==="draft_unapproved"?"DRAFT ORDER":"RANK","PLAYER","WORLD TIER","CLUB","DATE OF BIRTH"],g.rows.map(v=>[escape(v.rank),name(v.playerId),escape(v.tier),escape(v.club),escape(player(v.playerId).born)]))+'</section>';
   content.innerHTML='<section class="panel"><div class="section-heading"><h2>World Class · '+escape(season)+'</h2><span class="muted small">'+all.length+'명</span></div>'+body+'</section>';
 }else{
   const slots=xi.slots||[];
   if(!xi.formation||slots.length!==11){content.innerHTML='<section class="panel"><h2>Best XI</h2>'+empty("Best XI 평가 예정","시즌 대표 포메이션 및 11명 선정 후 표시됩니다.")+'</section>';return;}
   const slotMarkup=slots.map(v=>{const x=Number(v.x),y=Number(v.y);if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>100||y<0||y>100)return "";return '<div class="world-slot" style="left:'+x+'%;top:'+y+'%"><small>'+escape(v.position)+'</small><b>'+escape(player(v.playerId).nameKo||player(v.playerId).nameOriginal||v.playerId)+'</b></div>';}).join("");
   content.innerHTML='<section class="panel"><div class="section-heading"><h2>Best XI · '+escape(xi.formation)+'</h2></div><div class="world-pitch" aria-label="선발 배치"><div class="world-center-circle"></div>'+slotMarkup+'</div>'+table(["SLOT","PRIMARY POSITION","PLAYER","CLUB"],slots.map(v=>[escape(v.slot||v.position),escape(v.primaryPosition),name(v.playerId),escape(v.club)]))+'</section>';
 }
}
async function init(){
 try{
 const res=await fetch("./data/world-index.json",{cache:"no-store"});
 if(!res.ok)throw new Error("HTTP "+res.status);
 db=await res.json();
 if(db.schemaVersion!==1||!db.seasons||!db.players)throw new Error("Invalid schema");
 const seasons=Object.keys(db.seasons).sort();season=seasons.includes(q.get("season"))?q.get("season"):seasons[0];
 $("world-season").innerHTML=seasons.map(s=>'<option value="'+escape(s)+'">'+escape(s.replace("-","–"))+'</option>').join("");
 $("world-season").value=season;
 $("world-season").addEventListener("change",e=>{season=e.target.value;syncUrl();drawWorld();});
 document.querySelectorAll("[data-world-tab]").forEach(b=>b.addEventListener("click",()=>{tab=b.dataset.worldTab;syncUrl();drawWorld();}));
 content.addEventListener("click",e=>{const b=e.target.closest("[data-world-pos]");if(b){position=b.dataset.worldPos;drawWorld();}});
 drawWorld();
 }catch(err){status.textContent="LOAD ERROR";content.innerHTML='<section class="panel">'+empty("데이터 로드 실패","새로고침하거나 데이터 파일을 확인하세요.")+'</section>';console.error(err);}
}
init();
})();