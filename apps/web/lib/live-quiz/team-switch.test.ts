import { planTeamSwitch, type TeamSwitchContext } from "./team-switch";

const ME = "user-me";
const MATE = "user-mate";

function ctx(overrides: Partial<TeamSwitchContext> = {}): TeamSwitchContext {
  return {
    status: "lobby",
    maxTeamSize: null,
    userId: ME,
    currentTeam: { id: "team-a", captainUserId: MATE, memberUserIds: [MATE, ME] },
    targetTeam: { id: "team-b", captainUserId: "user-b", memberCount: 2 },
    ...overrides,
  };
}

describe("planTeamSwitch", () => {
  it("moves a plain member in the lobby, leaving the old team as it is", () => {
    expect(planTeamSwitch(ctx())).toEqual({
      ok: true,
      plan: {
        fromTeamId: "team-a",
        toTeamId: "team-b",
        deleteFromTeam: false,
        nextFromCaptainUserId: null,
        becomeTargetCaptain: false,
      },
    });
  });

  it.each(["active", "reveal", "between_rounds", "paused", "finished"])(
    "refuses once the game has left the lobby (%s)",
    (status) => {
      expect(planTeamSwitch(ctx({ status }))).toEqual({
        errorKey: "sessionNotJoinable",
      });
    }
  );

  it("refuses a target team that is not in this session", () => {
    expect(planTeamSwitch(ctx({ targetTeam: null }))).toEqual({
      errorKey: "teamNotFound",
    });
  });

  it("refuses a player who is not on any team of the session", () => {
    expect(planTeamSwitch(ctx({ currentTeam: null }))).toEqual({
      errorKey: "notMember",
    });
  });

  it("refuses moving to the team the player is already on", () => {
    expect(
      planTeamSwitch(
        ctx({ targetTeam: { id: "team-a", captainUserId: MATE, memberCount: 2 } })
      )
    ).toEqual({ errorKey: "sameTeam" });
  });

  it("refuses a full target team and allows one with a free seat", () => {
    expect(planTeamSwitch(ctx({ maxTeamSize: 2 }))).toEqual({
      errorKey: "teamFull",
    });
    expect(planTeamSwitch(ctx({ maxTeamSize: 3 }))).toMatchObject({ ok: true });
  });

  it("checks the lobby rule before anything else", () => {
    expect(
      planTeamSwitch(
        ctx({ status: "active", targetTeam: null, currentTeam: null })
      )
    ).toEqual({ errorKey: "sessionNotJoinable" });
  });

  it("passes the captain role to the oldest teammate with an account", () => {
    const result = planTeamSwitch(
      ctx({
        currentTeam: {
          id: "team-a",
          captainUserId: ME,
          memberUserIds: [ME, null, MATE, "user-late"],
        },
      })
    );
    expect(result).toMatchObject({
      ok: true,
      plan: { deleteFromTeam: false, nextFromCaptainUserId: MATE },
    });
  });

  it("deletes a team the last member leaves", () => {
    const result = planTeamSwitch(
      ctx({
        currentTeam: { id: "team-a", captainUserId: ME, memberUserIds: [ME] },
      })
    );
    expect(result).toMatchObject({
      ok: true,
      plan: { deleteFromTeam: true, nextFromCaptainUserId: null },
    });
  });

  it("makes the player captain of a target team that has none", () => {
    const result = planTeamSwitch(
      ctx({ targetTeam: { id: "team-b", captainUserId: null, memberCount: 1 } })
    );
    expect(result).toMatchObject({
      ok: true,
      plan: { becomeTargetCaptain: true },
    });
  });
});
