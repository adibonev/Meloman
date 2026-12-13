/**
 * @jest-environment node
 */
import { ANSWER_GRACE_MS } from "./answer-window";

// Each `.limit()` call resolves with the next queued result, in the order
// submitTeamAnswer reads: session row, then the team membership.
const queued: unknown[][] = [];
jest.mock("@meloman/db", () => {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "from", "where", "innerJoin", "leftJoin"]) {
    chain[method] = () => chain;
  }
  chain.limit = async () => queued.shift() ?? [];
  return { db: chain };
});
jest.mock("@/lib/pusher-server", () => ({
  broadcast: jest.fn(),
  PUSHER_EVENTS: {},
  quizChannel: (code: string) => `quiz-${code}`,
}));
jest.mock("@/lib/r2", () => ({ getDownloadUrl: jest.fn() }));

import { submitTeamAnswer } from "./play-service";

const ENDS_AT = 1_000_000;

function activeSession(currentQuestionId = "q2") {
  return {
    id: "session-1",
    status: "active",
    currentQuestionId,
    questionStartedAt: new Date(ENDS_AT - 30_000),
    questionEndsAt: new Date(ENDS_AT),
  };
}

function submitAt(nowMs: number, answeredQuestionId: string | null) {
  jest.spyOn(Date, "now").mockReturnValue(nowMs);
  return submitTeamAnswer(
    "user-1",
    "abc123",
    { questionType: "multiple_choice", optionIndex: 1 },
    undefined,
    answeredQuestionId
  );
}

describe("submitTeamAnswer: stale phones and the deadline", () => {
  afterEach(() => {
    queued.length = 0;
    jest.restoreAllMocks();
  });

  it("rejects an answer to a question that is no longer current", async () => {
    queued.push([activeSession("q2")]);
    await expect(submitAt(ENDS_AT - 10_000, "q1")).resolves.toEqual({
      errorKey: "questionChanged",
    });
  });

  it("rejects a stale question even after the reveal", async () => {
    queued.push([{ ...activeSession("q2"), status: "reveal" }]);
    await expect(submitAt(ENDS_AT - 10_000, "q1")).resolves.toEqual({
      errorKey: "questionChanged",
    });
  });

  it("goes past the checks when the question matches (or none is sent)", async () => {
    // No membership row queued, so the next check stops it: teamNotFound
    // proves the question and deadline checks let it through.
    queued.push([activeSession("q2")]);
    await expect(submitAt(ENDS_AT - 10_000, "q2")).resolves.toEqual({
      errorKey: "teamNotFound",
    });
    queued.push([activeSession("q2")]);
    await expect(submitAt(ENDS_AT - 10_000, null)).resolves.toEqual({
      errorKey: "teamNotFound",
    });
  });

  it("still takes an answer that arrives within the grace", async () => {
    queued.push([activeSession()]);
    await expect(submitAt(ENDS_AT + ANSWER_GRACE_MS - 1, "q2")).resolves.toEqual({
      errorKey: "teamNotFound",
    });
  });

  it("closes the question once the grace is over", async () => {
    queued.push([activeSession()]);
    await expect(submitAt(ENDS_AT + ANSWER_GRACE_MS + 1, "q2")).resolves.toEqual({
      errorKey: "questionClosed",
    });
  });
});
