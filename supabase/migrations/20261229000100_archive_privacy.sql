-- One statement so redaction and permissions succeed or roll back together.
-- Requires a verified private results backup. No real names or mapping belong in Git.
do $privacy$
declare
  aliases constant text[] := array[
    'The Playmaker', 'False Nine', 'The Libero', 'Box to Box', 'The Sweeper',
    'The Poacher', 'Wing Wizard', 'The Regista', 'The Tactician', 'Safe Hands',
    'The Finisher', 'The Captain', 'The Maestro', 'The Overlap', 'The Enforcer',
    'The Target Man', 'The Anchor', 'The Trequartista', 'The Inverted Winger',
    'The Super Sub', 'The Number Ten', 'The Set Piece Specialist'
  ];
  already_assigned integer;
  relation regclass;
begin
  lock table public.players in share row exclusive mode;
  if (select count(*) from public.players) <> cardinality(aliases)
     or (select count(*) from public.picks) <> 88
     or (select count(*) from public.standings) <> 22 then
    raise exception 'Unexpected archive size';
  end if;

  select count(*) into already_assigned from public.players where name = any(aliases);
  if already_assigned = 0 then
    -- Randomise once, independently of player IDs, ranks and names.
    with shuffled as (
      select id, row_number() over (order by gen_random_uuid()) as slot
      from public.players
    )
    update public.players p set name = aliases[s.slot]
    from shuffled s where s.id = p.id;
  end if;

  -- Never reshuffle an existing archive or silently accept a partial conversion.
  if (select count(distinct name) from public.players where name = any(aliases))
      <> cardinality(aliases) then
    raise exception 'Alias collision or incomplete conversion';
  end if;

  -- Limit this change to the eight archive tables and their sequences.
  foreach relation in array array[
    'public.players', 'public.picks', 'public.standings', 'public.teams',
    'public.matches', 'public.team_stats', 'public.match_stats', 'public.match_events'
  ]::regclass[] loop
    if not (select relrowsecurity from pg_class where oid = relation) then
      raise exception 'RLS required on %', relation;
    end if;
    execute format('revoke all privileges on table %s from public, anon, authenticated', relation);
    if relation = 'public.players'::regclass then
      grant select (id, name) on public.players to anon, authenticated;
    else
      execute format('grant select on table %s to anon, authenticated', relation);
    end if;
  end loop;

  revoke all privileges on sequence public.players_id_seq, public.picks_id_seq,
    public.match_events_id_seq from public, anon, authenticated;
end
$privacy$;
