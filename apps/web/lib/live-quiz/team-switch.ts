// Pure decision logic for "move me to another team" (lobby only). The
// play-service loads the rows and runs the plan; keeping the rules here
// lets jest cover them without a database.

export type TeamSwitchErrorKey =
  | "sessionNotJoinable"
  | "teamNotFound"
  | "notMember"
  | "sameTeam"
  | "teamFull";

export type TeamSwitchContext = {
  /** game_sessions.status — switching is allowed only in the lobby. */
  status: string;
  maxTeamSize: number | null;
  userId: string;
  /** The player's current team in this session, or null if none. */
  currentTeam: {
    id: string;
    captainUserId: string | null;
    /** Member user ids in join order, the player included. */
    memberUserIds: (string | null)[];
  } | null;
  /** The chosen team, or null if it is not a team of this session. */
  targetTeam: {
    id: string;
    captainUserId: string | null;
    memberCount: number;
  } | null;
};

export type TeamSwitchPlan = {
  fromTeamId: string;
  toTeamId: string;
  /** Nobody is left behind: the empty team is removed from the lobby. */
  deleteFromTeam: boolean;
  /** The player was captain and teammates remain: the role passes on. */
  nextFromCaptainUserId: string | null;
  /** The target team has no captain (edge case): the player takes it. */
  becomeTargetCaptain: boolean;
};

export function planTeamSwitch(
  ctx: TeamSwitchContext
): { errorKey: TeamSwitchErrorKey } | { ok: true; plan: TeamSwitchPlan } {
  // Once the first question starts the status leaves "lobby" for good, so
  // this is the "rounds have not started" rule.
  if (ctx.status !== "lobby") return { errorKey: "sessionNotJoinable" };
  if (!ctx.targetTeam) return { errorKey: "teamNotFound" };
  if (!ctx.currentTeam) return { errorKey: "notMember" };
  if (ctx.currentTeam.id === ctx.targetTeam.id) return { errorKey: "sameTeam" };
  if (
    ctx.maxTeamSize !== null &&
    ctx.targetTeam.memberCount >= ctx.maxTeamSize
  ) {
    return { errorKey: "teamFull" };
  }

  const remaining = ctx.currentTeam.memberUserIds.filter(
    (id) => id !== ctx.userId
  );
  const deleteFromTeam = remaining.length === 0;
  const wasCaptain = ctx.currentTeam.captainUserId === ctx.userId;
  // Oldest remaining member with an account becomes captain: only a
  // captain can submit answers, so the team must not be left without one.
  const nextFromCaptainUserId =
    wasCaptain && !deleteFromTeam
      ? (remaining.find((id): id is string => id !== null) ?? null)
      : null;

  return {
    ok: true,
    plan: {
      fromTeamId: ctx.currentTeam.id,
      toTeamId: ctx.targetTeam.id,
      deleteFromTeam,
      nextFromCaptainUserId,
      becomeTargetCaptain: ctx.targetTeam.captainUserId === null,
    },
  };
}
