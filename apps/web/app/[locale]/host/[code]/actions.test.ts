/**
 * Question phases on the server: each question opens with only the
 * question (`reading`, or first `listening` while its clip plays), the
 * host's next press opens the answers and starts the timer (`active`).
 * The database is a small fake (lib/test-utils/fake-db.ts).
 */

jest.mock("@meloman/db", () =>
  jest.requireActual("@/lib/test-utils/fake-db").fakeDbModule
);

jest.mock("@/auth", () => ({
  auth: async () => ({ user: { id: "host-1" } }),
}));

const broadcast = jest.fn();
jest.mock("@/lib/pusher-server", () => ({
  broadcast: (...args: unknown[]) => broadcast(...args),
  PUSHER_EVENTS: {
    questionStarted: "question-started",
    questionRevealed: "question-revealed",
    scoresUpdated: "scores-updated",
    sessionPaused: "session-paused",
    sessionResumed: "session-resumed",
    sessionFinished: "session-finished",
  },
  quizChannel: (code: string) => `quiz-${code}`,
}));

import {
  openAnswersAction,
  pauseSessionAction,
  resumeSessionAction,
  revealAnswerAction,
  showQuestionAction,
  startRoundAction,
} from "./actions";
import {
  resetFakeDb,
  selectResults,
  updateResults,
  updates,
} from "@/lib/test-utils/fake-db";

type Row = Record<string, unknown>;

function session(overrides: Row = {}): Row {
  return {
    id: "s1",
    hostId: "host-1",
    status: "reading",
    quizId: "quiz-1",
    currentQuestionId: "q1",
    questionStartedAt: null,
    questionEndsAt: null,
    pausedAt: null,
    pausedFromStatus: null,
    ...overrides,
  };
}

function question(overrides: Row = {}): Row {
  return {
    id: "q1",
    questionType: "multiple_choice",
    orderIndex: 0,
    parentQuestionId: null,
    subIndex: null,
    timeLimitSeconds: 40,
    mediaUrl: null,
    mediaType: null,
    roundId: "r1",
    roundOrderIndex: 0,
    roundType: "standard",
    advancementTopN: null,
    ...overrides,
  };
}

beforeEach(() => {
  resetFakeDb();
  broadcast.mockClear();
  jest.spyOn(Date, "now").mockReturnValue(1_000_000);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("startRoundAction", () => {
  it("opens the round's first question with only the question: no timer yet", async () => {
    selectResults.push([
      session({ status: "round_intro", currentQuestionId: null }),
    ]);
    selectResults.push([question()]);

    await expect(startRoundAction("abc123")).resolves.toEqual({ ok: true });

    expect(updates[0]).toMatchObject({
      status: "reading",
      currentQuestionId: "q1",
      questionStartedAt: null,
      questionEndsAt: null,
    });
    expect(broadcast).toHaveBeenCalledWith(
      "quiz-ABC123",
      "question-started",
      expect.objectContaining({ questionId: "q1", phase: "reading" })
    );
  });

  it("opens an audio question with its clip first", async () => {
    selectResults.push([
      session({ status: "round_intro", currentQuestionId: null }),
    ]);
    selectResults.push([
      question({ mediaUrl: "q/clip.mp3", mediaType: "audio" }),
    ]);

    await startRoundAction("abc123");

    expect(updates[0]).toMatchObject({ status: "listening" });
  });
});

describe("showQuestionAction", () => {
  it("shows the question when the clip ends", async () => {
    selectResults.push([session({ status: "listening" })]);
    updateResults.push([{ id: "s1" }]);

    await expect(showQuestionAction("ABC123", "q1")).resolves.toEqual({
      ok: true,
    });

    expect(updates).toEqual([{ status: "reading" }]);
    expect(broadcast).toHaveBeenCalledWith(
      "quiz-ABC123",
      "question-started",
      expect.objectContaining({ phase: "reading" })
    );
  });

  it("ignores a late clip end from the previous question", async () => {
    selectResults.push([session({ status: "listening", currentQuestionId: "q2" })]);

    await expect(showQuestionAction("ABC123", "q1")).resolves.toEqual({
      errorKey: "invalidState",
    });
    expect(updates).toEqual([]);
  });

  it("changes nothing when the question already shows (a replay ended)", async () => {
    selectResults.push([session({ status: "reading" })]);

    await expect(showQuestionAction("ABC123", "q1")).resolves.toEqual({
      ok: true,
    });
    expect(updates).toEqual([]);
    expect(broadcast).not.toHaveBeenCalled();
  });

  it("never sends an answered question back to its question phase", async () => {
    for (const status of ["active", "reveal"]) {
      selectResults.push([session({ status })]);
      await expect(showQuestionAction("ABC123", "q1")).resolves.toEqual({
        errorKey: "invalidState",
      });
    }
    expect(updates).toEqual([]);
  });
});

describe("openAnswersAction", () => {
  it("opens the answers and starts the timer now", async () => {
    selectResults.push([session({ status: "reading" })]);
    selectResults.push([{ timeLimitSeconds: 40 }]);
    updateResults.push([{ id: "s1" }]);

    await expect(openAnswersAction("ABC123")).resolves.toEqual({ ok: true });

    expect(updates[0]).toEqual({
      status: "active",
      questionStartedAt: new Date(1_000_000),
      questionEndsAt: new Date(1_040_000),
    });
    expect(broadcast).toHaveBeenCalledWith(
      "quiz-ABC123",
      "question-started",
      expect.objectContaining({ phase: "active", endsAt: 1_040_000 })
    );
  });

  it("waits for the clip: no answers while it plays", async () => {
    selectResults.push([session({ status: "listening" })]);

    await expect(openAnswersAction("ABC123")).resolves.toEqual({
      errorKey: "invalidState",
    });
    expect(updates).toEqual([]);
  });
});

describe("revealAnswerAction", () => {
  it("can't reveal a question whose answers never opened", async () => {
    for (const status of ["listening", "reading"]) {
      selectResults.push([session({ status })]);
      await expect(revealAnswerAction("ABC123")).resolves.toEqual({
        errorKey: "invalidState",
      });
    }
    expect(updates).toEqual([]);
  });
});

describe("pause and resume before the answers open", () => {
  it("pauses from reading and comes back to reading, without a timer", async () => {
    selectResults.push([session({ status: "reading" })]);
    await expect(pauseSessionAction("ABC123")).resolves.toEqual({ ok: true });
    expect(updates[0]).toMatchObject({
      status: "paused",
      pausedFromStatus: "reading",
    });

    selectResults.push([
      session({
        status: "paused",
        pausedFromStatus: "reading",
        pausedAt: new Date(990_000),
      }),
    ]);
    await expect(resumeSessionAction("ABC123")).resolves.toEqual({ ok: true });
    expect(updates[1]).toMatchObject({
      status: "reading",
      questionStartedAt: null,
      questionEndsAt: null,
    });
  });

  it("pauses while the clip plays", async () => {
    selectResults.push([session({ status: "listening" })]);
    await expect(pauseSessionAction("ABC123")).resolves.toEqual({ ok: true });
    expect(updates[0]).toMatchObject({ pausedFromStatus: "listening" });
  });
});
