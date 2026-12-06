import {
  mediaKeysToPreload,
  optionImageKeys,
  questionMedia,
} from "./question-media";

const row = (over: Partial<Parameters<typeof questionMedia>[0]> = {}) => ({
  questionType: "multiple_choice",
  mediaUrl: null,
  mediaType: null,
  ...over,
});

describe("questionMedia", () => {
  it("uses media_type when set", () => {
    expect(
      questionMedia(row({ mediaUrl: "quiz-video/a.mp4", mediaType: "video" }))
    ).toEqual({ kind: "video", key: "quiz-video/a.mp4" });
  });

  it("reads older audio and image-reveal rows by their type", () => {
    expect(
      questionMedia(row({ questionType: "audio", mediaUrl: "quiz-audio/a.mp3" }))
    ).toEqual({ kind: "audio", key: "quiz-audio/a.mp3" });
    expect(
      questionMedia(
        row({ questionType: "image_reveal", mediaUrl: "quiz-images/a.jpg" })
      )
    ).toEqual({ kind: "image", key: "quiz-images/a.jpg" });
  });

  it("falls back to the block's media", () => {
    const block = row({
      questionType: "block",
      mediaUrl: "quiz-images/b.png",
      mediaType: "image",
    });
    expect(questionMedia(row(), block)).toEqual({
      kind: "image",
      key: "quiz-images/b.png",
    });
    expect(
      questionMedia(
        row({ mediaUrl: "quiz-images/own.png", mediaType: "image" }),
        block
      )?.key
    ).toBe("quiz-images/own.png");
  });

  it("is null without media", () => {
    expect(questionMedia(row())).toBeNull();
  });
});

describe("optionImageKeys", () => {
  it("keeps positions and drops an all-empty list", () => {
    expect(optionImageKeys(["a.png", null, "", "d.png"])).toEqual([
      "a.png",
      null,
      null,
      "d.png",
    ]);
    expect(optionImageKeys([null, null, null, null])).toEqual([]);
    expect(optionImageKeys(null)).toEqual([]);
  });
});

describe("mediaKeysToPreload", () => {
  it("lists the media and the option images, not image-reveal pictures", () => {
    expect(
      mediaKeysToPreload({
        ...row({ mediaUrl: "quiz-audio/a.mp3", mediaType: "audio" }),
        optionImages: ["i1.png", null, null, "i4.png"],
      })
    ).toEqual(["quiz-audio/a.mp3", "i1.png", "i4.png"]);
    expect(
      mediaKeysToPreload({
        ...row({ questionType: "image_reveal", mediaUrl: "quiz-images/r.jpg" }),
        optionImages: null,
      })
    ).toEqual([]);
  });
});
