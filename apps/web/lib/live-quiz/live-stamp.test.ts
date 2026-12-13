import { liveStamp } from "./live-stamp";

describe("liveStamp", () => {
  const endsAt = new Date("2026-12-12T20:15:30.123Z");

  it("matches between the page (Date) and the API JSON (ISO string)", () => {
    const fromPage = liveStamp({
      status: "active",
      currentQuestionId: "q2",
      questionEndsAt: endsAt,
    });
    // What /api/sessions/[code] sends after JSON.stringify.
    const fromApi = liveStamp(
      JSON.parse(
        JSON.stringify({
          status: "active",
          currentQuestionId: "q2",
          questionEndsAt: endsAt,
        })
      )
    );
    expect(fromApi).toBe(fromPage);
  });

  it("changes when the question, the status or the deadline changes", () => {
    const base = { status: "active", currentQuestionId: "q1", questionEndsAt: endsAt };
    const stamp = liveStamp(base);
    expect(liveStamp({ ...base, currentQuestionId: "q2" })).not.toBe(stamp);
    expect(liveStamp({ ...base, status: "reveal" })).not.toBe(stamp);
    // Resume after a pause shifts the deadline.
    expect(
      liveStamp({ ...base, questionEndsAt: new Date(endsAt.valueOf() + 4_000) })
    ).not.toBe(stamp);
  });

  it("handles a lobby with no question", () => {
    expect(
      liveStamp({ status: "lobby", currentQuestionId: null, questionEndsAt: null })
    ).toBe("lobby|-|-");
  });
});
