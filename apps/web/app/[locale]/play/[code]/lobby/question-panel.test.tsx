import { createElement } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QuestionPanel } from "./question-panel";

// The captain's answer must never vanish silently: when the request itself
// fails (no connection, server error, a new deploy while the page was
// open) the phone says it didn't go through.

// next-intl ships ESM only; look keys up (dotted ones too) in the real
// Bulgarian messages.
jest.mock("next-intl", () => {
  const all = jest.requireActual("@/messages/bg.json");
  return {
    useTranslations: (namespace: string) => (key: string) =>
      String(
        key
          .split(".")
          .reduce(
            (node: Record<string, unknown>, part) =>
              node?.[part] as Record<string, unknown>,
            all[namespace]
          ) ?? key
      ),
  };
});

const refresh = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const submitAnswerAction = jest.fn();
jest.mock("../actions", () => ({
  submitAnswerAction: (...args: unknown[]) => submitAnswerAction(...args),
}));

const messages = jest.requireActual("@/messages/bg.json");

function renderPanel() {
  render(
    createElement(QuestionPanel, {
      code: "ABC123",
      status: "active",
      question: {
        id: "q1",
        questionType: "multiple_choice",
        questionText: "Who sang it?",
        options: ["Queen", "ABBA", "Cher", "Aqua"],
        maxPoints: 1,
        timeLimitSeconds: 20,
        correctAnswerLabel: null,
        blankCount: 0,
        signedImageUrl: null,
        mediaBlurPx: null,
        mediaAttribution: null,
        questionImage: null,
        optionImages: [],
        blockText: null,
        progress: null,
        maxWager: null,
      },
      isCaptain: true,
      hasSubmitted: false,
      teamResult: null,
      isEliminated: false,
      cutoffApplied: false,
      leaderboard: [],
      roundBreak: null,
      myTeamId: "t1",
      timerEndsAtMs: null,
      serverNowMs: 0,
    })
  );
}

async function pick(option: string) {
  await act(async () => {
    fireEvent.click(screen.getByText(option));
  });
}

describe("QuestionPanel answer submit", () => {
  beforeEach(() => {
    refresh.mockClear();
    submitAnswerAction.mockReset();
  });

  it("says the answer didn't go through when the request fails", async () => {
    submitAnswerAction.mockRejectedValue(new Error("Failed to fetch"));
    renderPanel();

    await pick("ABBA");

    expect(
      screen.getByText(messages.PlayLobby.answerErrors.notSent)
    ).toBeTruthy();
    // Fetches the room's state: shows "submitted" if it got there after all.
    expect(refresh).toHaveBeenCalledTimes(1);
    // The options stay, so the captain can try again.
    expect(
      (screen.getByText("ABBA").closest("button") as HTMLButtonElement)
        .disabled
    ).toBe(false);
  });

  it("shows the server's own reason as before", async () => {
    submitAnswerAction.mockResolvedValue({ errorKey: "questionClosed" });
    renderPanel();

    await pick("ABBA");

    expect(
      screen.getByText(messages.PlayLobby.answerErrors.questionClosed)
    ).toBeTruthy();
  });

  it("refreshes after a successful submit, with no error", async () => {
    submitAnswerAction.mockResolvedValue({ ok: true });
    renderPanel();

    await pick("ABBA");

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByText(messages.PlayLobby.answerErrors.notSent)
    ).toBeNull();
  });
});
