/**
 * @jest-environment node
 */

import type { Session } from "next-auth";
import { auth } from "@/auth";
import { applyAnswerReview } from "@/lib/live-quiz/answer-review-service";
import { reviewAnswerAction } from "./actions";

jest.mock("server-only", () => ({}));

jest.mock("@/auth", () => ({ auth: jest.fn() }));

jest.mock("@/lib/live-quiz/answer-review-service", () => ({
  applyAnswerReview: jest.fn(),
}));

// The session lookup: db.select().from().where().limit() resolves to the
// rows in `sessionRows`.
let sessionRows: unknown[] = [];
jest.mock("@meloman/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: () => Promise.resolve(sessionRows) }),
      }),
    }),
  },
}));

const authMock = auth as unknown as jest.MockedFunction<
  () => Promise<Session | null>
>;
const applyMock = jest.mocked(applyAnswerReview);

const HOST_ID = "11111111-1111-4111-8111-111111111111";
const ANSWER_ID = "22222222-2222-4222-8222-222222222222";

function signedIn(id: string, role: "player" | "admin" | "super_admin") {
  authMock.mockResolvedValue({
    user: { id, email: "x@example.com", name: "X", role },
    expires: "2099-01-01T00:00:00.000Z",
  });
}

const intermissionSession = {
  id: "session-1",
  quizId: "quiz-1",
  hostId: HOST_ID,
  joinCode: "ABC123",
  status: "between_rounds",
  roundBreakPhase: "intermission",
  currentQuestionId: "q-3",
};

describe("reviewAnswerAction", () => {
  beforeEach(() => {
    sessionRows = [intermissionSession];
    applyMock.mockResolvedValue({ ok: true, changes: [], total: 7 });
  });

  it("refuses a signed-out user", async () => {
    authMock.mockResolvedValue(null);
    await expect(
      reviewAnswerAction("abc123", ANSWER_ID, { points: 1 })
    ).resolves.toEqual({ errorKey: "unauthorized" });
    expect(applyMock).not.toHaveBeenCalled();
  });

  it("refuses an admin who is not the session's host", async () => {
    signedIn("other-admin", "admin");
    await expect(
      reviewAnswerAction("abc123", ANSWER_ID, { points: 1 })
    ).resolves.toEqual({ errorKey: "forbidden" });
    expect(applyMock).not.toHaveBeenCalled();
  });

  it("refuses a player", async () => {
    signedIn("player-1", "player");
    await expect(
      reviewAnswerAction("abc123", ANSWER_ID, { points: 1 })
    ).resolves.toEqual({ errorKey: "forbidden" });
    expect(applyMock).not.toHaveBeenCalled();
  });

  it("lets the host re-score, as the reviewer", async () => {
    signedIn(HOST_ID, "admin");
    await expect(
      reviewAnswerAction("abc123", ANSWER_ID, { points: 1 })
    ).resolves.toEqual({ ok: true, total: 7 });
    expect(applyMock).toHaveBeenCalledWith({
      session: expect.objectContaining({ id: "session-1", roundBreakPhase: "intermission" }),
      answerId: ANSWER_ID,
      reviewerId: HOST_ID,
      review: { points: 1 },
    });
  });

  it("lets a super admin re-score someone else's session", async () => {
    signedIn("adi", "super_admin");
    await expect(
      reviewAnswerAction("abc123", ANSWER_ID, { points: 0 })
    ).resolves.toEqual({ ok: true, total: 7 });
    expect(applyMock).toHaveBeenCalledWith(
      expect.objectContaining({ reviewerId: "adi", review: { points: 0 } })
    );
  });

  it("reports an unknown session", async () => {
    signedIn(HOST_ID, "admin");
    sessionRows = [];
    await expect(
      reviewAnswerAction("nope", ANSWER_ID, { points: 1 })
    ).resolves.toEqual({ errorKey: "notFound" });
  });

  it.each([
    [{ points: -1 }],
    [{ points: 1.5 }],
    [{ points: "1" }],
    [{ points: 1, correct: true }],
    [{ correct: true }],
    [null],
  ])("refuses malformed input %j before touching anything", async (input) => {
    signedIn(HOST_ID, "admin");
    await expect(
      reviewAnswerAction("abc123", ANSWER_ID, input)
    ).resolves.toEqual({ errorKey: "invalidPoints" });
    expect(applyMock).not.toHaveBeenCalled();
  });

  it("refuses an answer id that is not a uuid", async () => {
    signedIn(HOST_ID, "admin");
    await expect(
      reviewAnswerAction("abc123", "1 or 1=1", { points: 1 })
    ).resolves.toEqual({ errorKey: "answerNotFound" });
    expect(applyMock).not.toHaveBeenCalled();
  });

  it("passes on the service's refusal (e.g. the intermission is over)", async () => {
    signedIn(HOST_ID, "admin");
    applyMock.mockResolvedValue({ errorKey: "invalidState" });
    await expect(
      reviewAnswerAction("abc123", ANSWER_ID, { points: 1 })
    ).resolves.toEqual({ errorKey: "invalidState" });
  });
});
