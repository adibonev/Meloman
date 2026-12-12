import {
  BLURRED_IMAGE_WIDTH,
  blurSigma,
  blurredImagePath,
  blurredPictureOf,
} from "./blurred-image";

const none = {
  questionType: "multiple_choice",
  mediaUrl: null,
  mediaType: null,
  mediaBlurPx: null,
};

describe("blurSigma", () => {
  it("scales the CSS blur to the copy's width", () => {
    expect(blurSigma(24)).toBeCloseTo(24 * (BLURRED_IMAGE_WIDTH / 400));
  });

  it("stays in sharp's range", () => {
    expect(blurSigma(0)).toBe(0.3);
    expect(blurSigma(100000)).toBe(1000);
  });
});

describe("blurredImagePath", () => {
  it("changes when the picture or its blur changes", () => {
    const base = blurredImagePath("q1", "images/a.jpg", 24);
    expect(base).toMatch(/^\/api\/questions\/q1\/blurred\?v=/);
    expect(blurredImagePath("q1", "images/b.jpg", 24)).not.toBe(base);
    expect(blurredImagePath("q1", "images/a.jpg", 30)).not.toBe(base);
    expect(blurredImagePath("q1", "images/a.jpg", 24)).toBe(base);
  });

  it("never carries the picture's key", () => {
    expect(blurredImagePath("q1", "images/secret.jpg", 24)).not.toContain(
      "secret"
    );
  });
});

describe("blurredPictureOf", () => {
  it("takes an image-reveal photo, with the default blur if unset", () => {
    expect(
      blurredPictureOf(
        { ...none, questionType: "image_reveal", mediaUrl: "img/1.jpg" },
        null
      )
    ).toEqual({ key: "img/1.jpg", blurPx: 24 });
  });

  it("takes a blurred picture, own or the block's", () => {
    const picture = {
      ...none,
      questionType: "block",
      mediaUrl: "img/block.jpg",
      mediaType: "image" as const,
      mediaBlurPx: 16,
    };
    expect(blurredPictureOf(none, picture)).toEqual({
      key: "img/block.jpg",
      blurPx: 16,
    });
  });

  it("ignores sharp pictures and other media", () => {
    expect(
      blurredPictureOf(
        { ...none, mediaUrl: "img/1.jpg", mediaType: "image" },
        null
      )
    ).toBeNull();
    expect(
      blurredPictureOf(
        { ...none, mediaUrl: "a/1.mp3", mediaType: "audio", mediaBlurPx: 10 },
        null
      )
    ).toBeNull();
  });
});
