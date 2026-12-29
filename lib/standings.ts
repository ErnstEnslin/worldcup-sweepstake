/** Input follows the leaderboard query's descending points order. */
export function competitionRanks(points: readonly number[]): number[] {
  const ranks: number[] = [];
  points.forEach((value, i) => {
    ranks.push(i > 0 && value === points[i - 1] ? ranks[i - 1] : i + 1);
  });
  return ranks;
}
