import {
  areAnswersVisible,
  isClipPlayable,
  isPausable,
  isQuestionOnScreen,
  isQuestionTextVisible,
  openingStatus,
  statusAfterClip,
  type SessionStatus,
} from "./question-phase";

const row = (
  overrides: Partial<Parameters<typeof openingStatus>[0]> = {}
) => ({
  questionType: "multiple_choice",
  mediaUrl: null,
  mediaType: null,
  ...overrides,
});

describe("openingStatus", () => {
  it("opens a plain question for reading (question first, answers later)", () => {
    expect(openingStatus(row())).toBe("reading");
  });

  it("opens with a picture or a video for reading: they show with the question", () => {
    expect(
      openingStatus(row({ mediaUrl: "q/pic.jpg", mediaType: "image" }))
    ).toBe("reading");
    expect(
      openingStatus(row({ mediaUrl: "q/clip.mp4", mediaType: "video" }))
    ).toBe("reading");
  });

  it("opens an audio question for listening: the clip first", () => {
    expect(
      openingStatus(row({ mediaUrl: "q/clip.mp3", mediaType: "audio" }))
    ).toBe("listening");
    // Older audio rows have no media_type.
    expect(
      openingStatus(row({ questionType: "audio", mediaUrl: "q/clip.mp3" }))
    ).toBe("listening");
  });

  it("listens to the block's shared clip for a sub-question without its own media", () => {
    const block = row({
      questionType: "block",
      mediaUrl: "b/clip.mp3",
      mediaType: "audio",
    });
    expect(openingStatus(row(), block)).toBe("listening");
    // Its own picture wins over the block's clip.
    expect(
      openingStatus(row({ mediaUrl: "q/pic.jpg", mediaType: "image" }), block)
    ).toBe("reading");
  });

  it("doesn't wait for a clip an audio question doesn't have", () => {
    expect(openingStatus(row({ questionType: "audio" }))).toBe("reading");
  });
});

describe("rounds without the question-first step", () => {
  it("opens a plain question straight with its answers and timer", () => {
    expect(openingStatus(row(), null, false)).toBe("active");
    expect(
      openingStatus(row({ mediaUrl: "q/pic.jpg", mediaType: "image" }), null, false)
    ).toBe("active");
  });

  it("still plays an audio clip first", () => {
    expect(
      openingStatus(row({ mediaUrl: "q/clip.mp3", mediaType: "audio" }), null, false)
    ).toBe("listening");
    const block = row({
      questionType: "block",
      mediaUrl: "b/clip.mp3",
      mediaType: "audio",
    });
    expect(openingStatus(row(), block, false)).toBe("listening");
  });

  it("goes from the clip straight to the answers", () => {
    expect(statusAfterClip(false)).toBe("active");
  });

  it("keeps the reading step in question-first rounds (the default)", () => {
    expect(statusAfterClip(true)).toBe("reading");
    expect(openingStatus(row(), null, true)).toBe("reading");
  });
});

describe("what each phase shows", () => {
  const cases: [SessionStatus, { text: boolean; answers: boolean; clip: boolean }][] = [
    ["listening", { text: false, answers: false, clip: true }],
    ["reading", { text: true, answers: false, clip: true }],
    ["active", { text: true, answers: true, clip: true }],
    ["reveal", { text: true, answers: true, clip: false }],
  ];

  it.each(cases)("%s", (status, expected) => {
    expect(isQuestionOnScreen(status)).toBe(true);
    expect(isQuestionTextVisible(status)).toBe(expected.text);
    expect(areAnswersVisible(status)).toBe(expected.answers);
    expect(isClipPlayable(status)).toBe(expected.clip);
  });

  it("has no question on screen outside a question", () => {
    for (const status of [
      "lobby",
      "between_rounds",
      "paused",
      "finished",
    ] as const) {
      expect(isQuestionOnScreen(status)).toBe(false);
      expect(areAnswersVisible(status)).toBe(false);
      expect(isClipPlayable(status)).toBe(false);
    }
  });
});

describe("isPausable", () => {
  it("pauses from any phase of a question", () => {
    for (const status of ["listening", "reading", "active", "reveal"]) {
      expect(isPausable(status)).toBe(true);
    }
  });

  it("doesn't pause outside a question", () => {
    for (const status of ["lobby", "between_rounds", "paused", "finished", null]) {
      expect(isPausable(status)).toBe(false);
    }
  });
});
