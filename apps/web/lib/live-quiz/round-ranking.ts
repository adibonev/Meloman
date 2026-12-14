// Team order shown after a round: places only, except before the last round,
// where teams need their points to decide how much to wager.

export type RankableTeam = {
  id: string;
  totalScore: number;
};

/**
 * Sorts teams by score (highest first) and gives each its place. Teams on
 * the same score share a place and the next place skips ahead, like in
 * sport: 1, 2, 2, 4. Tied teams keep their input order (the callers pass
 * teams in join order), so the list is stable between renders.
 */
export function rankWithTies<T extends RankableTeam>(
  teams: T[]
): (T & { place: number })[] {
  const sorted = [...teams].sort((a, b) => b.totalScore - a.totalScore);
  let place = 0;
  return sorted.map((team, index) => {
    if (index === 0 || team.totalScore !== sorted[index - 1].totalScore) {
      place = index + 1;
    }
    return { ...team, place };
  });
}

export type RankingEntry = {
  id: string;
  name: string;
  color: string;
  avatarEmoji: string;
  place: number;
  isActive: boolean;
  // Present only on the ranking before the last round.
  points?: number;
};

/**
 * True on the break right before the last round. `roundIds` holds one entry
 * per question in play order, so rounds without questions don't count.
 */
export function isLastRoundNext(
  roundIds: string[],
  currentRoundId: string | null | undefined
): boolean {
  const index = currentRoundId ? roundIds.lastIndexOf(currentRoundId) : -1;
  const next = index === -1 ? undefined : roundIds[index + 1];
  return next !== undefined && next === roundIds.at(-1);
}

/**
 * The ranking as it may leave the server: places, plus points only when
 * `showPoints`. Otherwise the scores are dropped here so they are not in the
 * page data either, not just hidden on screen.
 */
export function publicRanking(
  teams: {
    id: string;
    name: string;
    color: string;
    avatarEmoji: string;
    totalScore: number;
    isActive: boolean;
  }[],
  showPoints = false
): RankingEntry[] {
  return rankWithTies(teams).map((team) => ({
    id: team.id,
    name: team.name,
    color: team.color,
    avatarEmoji: team.avatarEmoji,
    place: team.place,
    isActive: team.isActive,
    ...(showPoints ? { points: team.totalScore } : {}),
  }));
}
