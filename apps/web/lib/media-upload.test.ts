import {
  checkMediaFile,
  isMediaKey,
  isMediaUploadKind,
  mediaKeyFor,
} from "./media-upload";

const ID = "3f2b8c1e-9a4d-4e6f-8b21-0c5d7e9f1a2b";

describe("checkMediaFile", () => {
  it("accepts allowed types within the size limit", () => {
    expect(checkMediaFile("audio", { type: "audio/mpeg", size: 1000 })).toBe(
      null
    );
    expect(checkMediaFile("audio", { type: "audio/x-m4a", size: 1000 })).toBe(
      null
    );
    expect(checkMediaFile("video", { type: "video/mp4", size: 80e6 })).toBe(
      null
    );
  });

  it("rejects wrong types, empty and oversized files", () => {
    expect(checkMediaFile("image", { type: "image/gif", size: 10 })).toBe(
      "mediaWrongType"
    );
    expect(checkMediaFile("image", { type: "image/png", size: 0 })).toBe(
      "mediaMissing"
    );
    expect(checkMediaFile("image", { type: "image/png", size: 50e6 })).toBe(
      "mediaTooLarge"
    );
  });
});

describe("media keys", () => {
  it("builds a key with the kind's folder and the right extension", () => {
    expect(mediaKeyFor("audio", "audio/x-m4a", ID)).toBe(
      `quiz-audio/${ID}.m4a`
    );
    expect(mediaKeyFor("image", "image/jpeg", ID)).toBe(
      `quiz-images/${ID}.jpg`
    );
    expect(mediaKeyFor("guestVideo", "video/mp4", ID)).toBe(
      `round-video/${ID}.mp4`
    );
  });

  it("accepts only keys this app would sign for that kind", () => {
    expect(isMediaKey("audio", `quiz-audio/${ID}.mp3`)).toBe(true);
    expect(isMediaKey("audio", `quiz-images/${ID}.jpg`)).toBe(false);
    expect(isMediaKey("audio", `quiz-audio/${ID}.mp4`)).toBe(false);
    expect(isMediaKey("audio", "quiz-audio/../secret.mp3")).toBe(false);
    expect(isMediaKey("audio", 42)).toBe(false);
  });

  it("knows the upload kinds", () => {
    expect(isMediaUploadKind("video")).toBe(true);
    expect(isMediaUploadKind("toString")).toBe(false);
  });
});
