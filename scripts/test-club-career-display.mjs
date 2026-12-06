import test from "node:test";
import assert from "node:assert/strict";
import {parentCareerTeam,displayCareerSpells} from "../assets/club-careers.mjs";

test("reserve and academy sides resolve to their known parent club", () => {
  for (const name of ["Barcelona B","Barcelona C","FC Barcelona Atlètic"]) {
    assert.deepEqual(parentCareerTeam({name}),{name:"FC Barcelona",id:"barcelona"});
  }
  assert.equal(parentCareerTeam({name:"Sporting CP B"}).id,"sporting");
  assert.equal(parentCareerTeam({name:"Real Madrid Castilla"}).id,"realmadrid");
  assert.equal(parentCareerTeam({name:"Paris Saint-Germain Academy"}).name,"Paris Saint-Germain FC");
  for (const name of ["Willem II","Boca Juniors","Barcelona S.C.","B SAD"]) {
    const team = {name};
    assert.equal(parentCareerTeam(team),team);
  }
});

test("parent club periods combine without changing source records", () => {
  const spells = [{from:2003,through:2004},{from:2004,through:2005},{from:2004,through:2021}];
  assert.deepEqual(displayCareerSpells(spells),[{from:2003,through:2021}]);
  assert.equal(spells[0].through,2004);
  const returns = [{from:2003,through:2004},{from:2005,through:2006,loan:true},{from:2009,through:null}];
  assert.deepEqual(displayCareerSpells(returns),returns);
});
