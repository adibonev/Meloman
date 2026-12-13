import {
  ANSWER_GRACE_MS,
  autoRevealDelayMs,
  isAnswerWindowOpen,
} from "./answer-window";

describe("answer window", () => {
  const endsAt = 100_000;

  it("is open before and at the deadline", () => {
    expect(isAnswerWindowOpen(endsAt, endsAt - 5_000)).toBe(true);
    expect(isAnswerWindowOpen(endsAt, endsAt)).toBe(true);
  });

  it("stays open for the grace after the deadline (answer still in flight)", () => {
    expect(isAnswerWindowOpen(endsAt, endsAt + 800)).toBe(true);
    expect(isAnswerWindowOpen(endsAt, endsAt + ANSWER_GRACE_MS)).toBe(true);
  });

  it("closes once the grace is over", () => {
    expect(isAnswerWindowOpen(endsAt, endsAt + ANSWER_GRACE_MS + 1)).toBe(false);
  });

  it("reveals only after the grace, so no in-time answer meets a reveal", () => {
    expect(autoRevealDelayMs(endsAt, endsAt - 10_000)).toBe(10_000 + ANSWER_GRACE_MS);
    expect(autoRevealDelayMs(endsAt, endsAt)).toBe(ANSWER_GRACE_MS);
    expect(autoRevealDelayMs(endsAt, endsAt + 60_000)).toBe(0);
  });
});
