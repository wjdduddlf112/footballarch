import test from "node:test";
import assert from "node:assert/strict";
import {worldHistory} from "../assets/world-history.mjs";

test("World history counts unique selections and consecutive seasons across century", () => {
  const h = worldHistory({
    records:[{competition:"ucl",season:"1999-00"},{competition:"laliga",season:"2002-03"},{competition:"worldcup",season:"2002"}],
    selections:[{season:"1999-00",worldClass:true},{season:"1999-00",worldClass:true,xi:"ST"},{season:"2000-01",worldClass:true},{season:"2003-04",worldClass:true}]
  });
  assert.deepEqual([h.wc,h.xi,h.longest,h.first,h.last],[3,1,2,"1999-00","2003-04"]);
  assert.deepEqual(h.timeline.map(t=>t.state),["xi","wc","unknown","unlisted","wc"]);
});

test("World history distinguishes missing records from absent selections and excludes World Cup", () => {
  const h = worldHistory({records:[{competition:"worldcup",season:"2002"}],selections:[]});
  assert.deepEqual([h.wc,h.xi,h.longest,h.timeline.length],[0,0,0,0]);
  assert.equal(h.first,undefined);
  const r = worldHistory({records:[{competition:"ucl",season:"2024-25"}],selections:[]});
  assert.equal(r.timeline[0].state,"unlisted");
});

test("Best XI alone does not fabricate World Class membership", () => {
  const h = worldHistory({selections:[{season:"2025-26",xi:"GK"}]});
  assert.deepEqual([h.wc,h.xi,h.longest],[0,1,0]);
  assert.equal(h.timeline[0].state,"xi");
});

test("active players outside covered leagues extend to the latest published season without inventing selections", () => {
  const h = worldHistory({records:[{competition:"laliga",season:"2022-23"}],selections:[{season:"2022-23",worldClass:true,xi:"ST"}],clubCareer:{spells:[{from:2023,through:null}]}}, "2025-26");
  assert.deepEqual(h.timeline.map(t=>[t.season,t.state]),[["2022-23","xi"],["2023-24","unknown"],["2024-25","unknown"],["2025-26","unknown"]]);
  assert.equal(h.wc,1);assert.equal(h.xi,1);
});
test("retired player is not extended to the current season", () => {
  const h = worldHistory({retired:true,records:[{competition:"seriea",season:"2008-09"}],clubCareer:{spells:[{from:1984,through:2009}]}}, "2025-26");
  assert.equal(h.timeline.at(-1).season,"2008-09");
});
test("a verified later World Cup appearance extends coverage without counting it as a club selection", () => {
  const h = worldHistory({records:[{competition:"laliga",season:"2022-23"},{competition:"worldcup",season:"2026"}]}, "2025-26");
  assert.equal(h.timeline.at(-1).season,"2025-26");assert.equal(h.timeline.at(-1).state,"unknown");
});
