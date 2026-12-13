/**
 * Player side of the question phases: no answer is accepted before the
 * host opens the answers, and the play-state API (mobile app) gives no
 * question text while the clip plays and no options before the answers.
 */

jest.mock("@meloman/db", () =>
  jest.requireActual("@/lib/test-utils/fake-db").fakeDbModule
);
jest.mock("@/lib/r2", () => ({ getDownloadUrl: async () => "signed" }));
jest.mock("@/lib/pusher-server", () => ({
  broadcast: jest.fn(),
  PUSHER_EVENTS: { scoresUpdated: "scores-updated" },
  quizChannel: (code: string) => `quiz-${code}`,
}));
jest.mock("@/lib/live-quiz/block-results", () => ({
  loadBlockReveal: async () => ({
    mode: "normal",
    summary: null,
    maskScores: <T,>(teams: T[]) => teams,
  }),
}));

import { getPlayState, submitTeamAnswer } from "./play-service";
import { resetFakeDb, selectResults } from "@/lib/test-utils/fake-db";

beforeEach(() => resetFakeDb());

describe("submitTeamAnswer before the answers open", () => {
  it.each(["listening", "reading"])("refuses an answer in %s", async (status) => {
    selectResults.push([
      {
        id: "s1",
        status,
        currentQuestionId: "q1",
        questionStartedAt: null,
        questionEndsAt: null,
      },
    ]);

    await expect(
      submitTeamAnswer("user-1", "abc123", {
        questionType: "multiple_choice",
        optionIndex: 0,
      } as never)
    ).resolves.toEqual({ errorKey: "sessionNotJoinable" });
  });
});

describe("getPlayState per phase", () => {
  function queue(status: string) {
    selectResults.push([
      {
        id: "s1",
        status,
        pausedFromStatus: null,
        currentQuestionId: "q1",
        questionEndsAt: null,
        quizTheme: "modern",
      },
    ]);
    // No teams, so no membership / answer queries.
    selectResults.push([]);
    selectResults.push([
      {
        id: "q1",
        questionType: "multiple_choice",
        questionText: "Which film?",
        options: ["A", "B", "C", "D"],
        correctAnswer: 1,
        pointsBase: 1,
        timeLimitSeconds: 40,
        mediaUrl: null,
        mediaAttribution: null,
        mediaBlurPx: null,
      },
    ]);
  }

  async function questionIn(status: string) {
    queue(status);
    const state = await getPlayState("user-1", "abc123", "https://x");
    if (!("ok" in state)) throw new Error("no state");
    return state.question;
  }

  it("hides the question text and options while the clip plays", async () => {
    expect(await questionIn("listening")).toMatchObject({
      questionText: "",
      options: [],
    });
  });

  it("shows the question but no options while it is read", async () => {
    expect(await questionIn("reading")).toMatchObject({
      questionText: "Which film?",
      options: [],
    });
  });

  it("shows the options once the answers are open", async () => {
    expect(await questionIn("active")).toMatchObject({
      questionText: "Which film?",
      options: ["A", "B", "C", "D"],
      correctAnswerLabel: null,
    });
  });
});
