import assert from "node:assert/strict";
import {eligible, escape, playerStats} from "../assets/archive.mjs";
import {seasonBestXi, seasonPlayerTable} from "../assets/season.mjs";
import {matchKey, matchMarkup, tournamentModel} from "../assets/tournament.mjs";

export function checkUefaDisplay(data) {
  const competition = data.meta.competitionId;
  const scope = {data,competition,context:competition + "-" + data.meta.season,season:data.meta.season,
    team:escape,findTeam:id => data.clubs.find(club => club.id === id), detail:true};
  const model = tournamentModel(data);
  assert.deepEqual(model.matches.map(matchKey).sort(),(data.matches || []).map(matchKey).sort());
  for (const match of model.matches) {
    const html = matchMarkup(match,escape);
    assert(html.includes(escape(match.home)) && html.includes(escape(match.away)));
    if (match.venue) assert(html.includes(escape(match.venue)));
    if (match.neutral) assert(html.includes("중립") || !match.venue);
  }
  const players = (data.players || []).filter(eligible);
  const lineup = seasonBestXi(scope);
  const table = seasonPlayerTable(players,scope);
  assert.deepEqual([...table.matchAll(/<a class="player-link" href="([^"]+)"/g)].map(([,href]) => href).sort(),
    players.map(player => {
      const query = new URLSearchParams({id:player.id,from:scope.context});
      return escape("./players.html?" + query);
    }).sort());
  if (data.bestXi?.length === 11) {
    assert.equal([...lineup.matchAll(/class="slot archive-slot"/g)].length,11);
    assert(lineup.includes("주 포지션") && !lineup.includes("선정 근거"));
  }
  const final = model.ties.find(tie => tie.phase === "final");
  if (model.rounds.includes("final")) assert(final?.winner);
  return {model,players};
}

export function checkMissingStats(data) {
  const competition = data.meta.competitionId;
  const stats = p => playerStats(p,data,competition);
  assert.equal(stats({goals:0}).goals,0);
  assert.equal(stats({goals:null}).goals,undefined);
  assert.equal(stats({position:"GK",goalsConceded:0}).goalsConceded,0);
  assert.equal(stats({assists:3}).assists,undefined);
  const audit = data.audit.uelHistoricalPatch ?? data.audit.ueclHistoricalPatch;
  for (const held of audit.held.filter(x => x.entity?.type === "player")) {
    const player = data.players.find(p => p.id === held.entity.id);
    assert(player);
    for (const field of held.fields.filter(field => ["assists","minutes"].includes(field))) assert.equal(stats(player)[field],undefined);
  }
}
