import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const migration = await readFile(
  new URL("../supabase/migrations/20261229172228_archive_integrity.sql", import.meta.url),
  "utf8",
);

// Only the existing columns and constraints that the migration depends on.
const fixture = `
  create table teams (id bigint primary key, pot int);
  create table picks (
    player_id bigint not null, team_id bigint not null references teams on delete cascade,
    pot int not null, unique (player_id, pot)
  );
  create table matches (
    id bigint primary key, home_team_id bigint references teams,
    away_team_id bigint references teams, winner_team_id bigint,
    home_goals int, away_goals int, home_red int, away_red int,
    home_yellow int, away_yellow int, espn_event_id bigint
  );
  create index matches_espn_event_id_idx on matches (espn_event_id);
  insert into teams values (1,1), (2,4), (3,1), (4,null);
  insert into picks values (1,1,1), (1,2,4), (2,1,1);
  insert into matches values (1,1,2,2,0,0,0,0,0,0,123);
  insert into matches (id) values (2), (3);
`;

test("archive integrity migration", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(fixture);
  const snapshot = async () => (await db.query(`
    select (select json_agg(t order by id) from teams t) teams,
           (select json_agg(p order by player_id, pot) from picks p) picks,
           (select json_agg(m order by id) from matches m) matches
  `)).rows;
  const before = await snapshot();

  await t.test("a late failure restores the original schema", async () => {
    await db.exec("update matches set home_goals=-1 where id=1");
    await assert.rejects(db.exec(migration), { code: "23514" });
    assert.equal((await db.query(`
      select count(*)::int as n from pg_constraint where conname in
        ('teams_id_pot_key', 'picks_player_team_key')
    `)).rows[0].n, 0);
    await db.exec("update matches set home_goals=0 where id=1");
  });

  await db.exec(migration);
  assert.deepEqual(await snapshot(), before);

  const invalid = [
    ["team below range", "insert into teams values (5,0)", "23514"],
    ["team above range", "insert into teams values (5,5)", "23514"],
    ["invalid pick pot", "insert into picks values (3,1,5)", "23514"],
    ["wrong pot", "insert into picks values (3,1,2)", "23503"],
    ["unassigned pot", "insert into picks values (3,4,2)", "23503"],
    ["changing a picked pot", "update teams set pot=3 where id=1", "23503"],
    ["repeat team", "insert into picks values (2,1,2)", "23505"],
    ["repeat pot", "insert into picks values (1,3,1)", "23505"],
    ["same opponents", "update matches set away_team_id=1 where id=1", "23514"],
    ["unrelated winner", "update matches set winner_team_id=3 where id=1", "23514"],
    ["unknown opponents with winner", "update matches set winner_team_id=3 where id=2", "23514"],
    ["duplicate event", "update matches set espn_event_id=123 where id=2", "23505"],
  ];
  for (const side of ["home", "away"]) {
    for (const stat of ["goals", "yellow", "red"]) {
      const column = side + "_" + stat;
      invalid.push([column, "update matches set " + column + "=-1 where id=2", "23514"]);
    }
  }
  for (const [label, statement, code] of invalid) {
    await t.test(label, () => assert.rejects(db.exec(statement), { code }));
  }
  await t.test("deleting an unreferenced match participant cascades to picks only", async () => {
    await db.exec("insert into picks values (4,3,1); delete from teams where id=3");
    assert.equal((await db.query("select * from picks")).rows.length, 3);
  });
});
