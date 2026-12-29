select
 (select count(*) from public.teams) teams,
 (select count(*) from public.teams where pot not between 1 and 4) bad_team_pots,
 (select count(*) from public.picks) picks,
 (select count(*) from public.picks p left join public.teams t on t.id=p.team_id where p.pot not between 1 and 4 or p.pot is distinct from t.pot) bad_picks,
 (select count(*)-count(distinct (player_id,team_id)) from public.picks) duplicate_picks,
 count(*) matches, count(espn_event_id)-count(distinct espn_event_id) duplicate_events,
 count(*) filter(where home_team_id=away_team_id or
 (winner_team_id is not null and winner_team_id is distinct from home_team_id and winner_team_id is distinct from away_team_id)
 or least(home_goals,away_goals,home_yellow,away_yellow,home_red,away_red)<0) bad_matches,
 (select count(*) from public.standings s where s.total_points is distinct from (select sum(ts.points) from public.picks p join public.team_stats ts on ts.team_id=p.team_id where p.player_id=s.player_id)) bad_totals
from public.matches;
