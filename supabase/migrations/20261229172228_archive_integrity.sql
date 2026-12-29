-- One statement: an incompatible historical row rolls back every change.
do $integrity$
begin
  alter table public.teams
    add constraint teams_pot_range check (pot between 1 and 4),
    add constraint teams_id_pot_key unique (id, pot);

  -- Keep the existing player/pot uniqueness and team deletion behaviour.
  alter table public.picks
    drop constraint picks_team_id_fkey,
    add constraint picks_player_team_key unique (player_id, team_id),
    add constraint picks_pot_range check (pot between 1 and 4),
    add constraint picks_team_id_fkey foreign key (team_id, pot)
      references public.teams (id, pot) on delete cascade;

  -- A shootout may have a winner and a level score. Missing stats stay null.
  alter table public.matches
    add constraint matches_distinct_teams check (home_team_id <> away_team_id),
    add constraint matches_winner_participates check (
      winner_team_id is null
      or winner_team_id is not distinct from home_team_id
      or winner_team_id is not distinct from away_team_id
    ),
    add constraint matches_goals_nonnegative check (home_goals >= 0 and away_goals >= 0),
    add constraint matches_cards_nonnegative check (
      home_yellow >= 0 and away_yellow >= 0 and home_red >= 0 and away_red >= 0
    ),
    add constraint matches_espn_event_id_key unique (espn_event_id);

  -- The unique constraint provides the same lookup index, including nulls.
  drop index public.matches_espn_event_id_idx;
end
$integrity$;
