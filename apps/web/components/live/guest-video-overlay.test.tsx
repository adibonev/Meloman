import { createElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GuestVideoOverlay } from "./guest-video-overlay";

// The guest-host video on the TV: replay and play/pause by button or key,
// and while it is open SPACE controls the video, never the quiz behind it.

jest.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

describe("GuestVideoOverlay", () => {
  let playSpy: jest.SpyInstance;
  let pauseSpy: jest.SpyInstance;
  // Stands in for the presentation shell's SPACE handler (bubble phase).
  const quizKeys = jest.fn();

  beforeEach(() => {
    playSpy = jest
      .spyOn(window.HTMLMediaElement.prototype, "play")
      .mockImplementation(() => Promise.resolve());
    pauseSpy = jest
      .spyOn(window.HTMLMediaElement.prototype, "pause")
      .mockImplementation(() => undefined);
    window.addEventListener("keydown", quizKeys);
  });

  afterEach(() => {
    window.removeEventListener("keydown", quizKeys);
    quizKeys.mockClear();
    cleanup();
    jest.restoreAllMocks();
  });

  function openOverlay() {
    render(
      createElement(GuestVideoOverlay, {
        signedUrl: "https://example.com/guest.mp4",
      })
    );
    fireEvent.click(screen.getByText("guestVideoButton"));
    return document.querySelector("video") as HTMLVideoElement;
  }

  function setPaused(video: HTMLVideoElement, paused: boolean) {
    Object.defineProperty(video, "paused", {
      configurable: true,
      get: () => paused,
    });
  }

  it("pauses and resumes with SPACE, without moving the quiz on", () => {
    const video = openOverlay();

    setPaused(video, false);
    fireEvent.keyDown(document.body, { code: "Space", key: " " });
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    setPaused(video, true);
    playSpy.mockClear();
    fireEvent.keyDown(document.body, { code: "Space", key: " " });
    expect(playSpy).toHaveBeenCalledTimes(1);

    expect(quizKeys).not.toHaveBeenCalled();
  });

  it("has a play/pause button next to replay", () => {
    const video = openOverlay();
    setPaused(video, true);
    playSpy.mockClear();

    fireEvent.click(screen.getByText(/mediaPlay/));
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("restarts from 0 with R", () => {
    const video = openOverlay();
    video.currentTime = 12;
    playSpy.mockClear();

    fireEvent.keyDown(document.body, { code: "KeyR", key: "r" });
    expect(video.currentTime).toBe(0);
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("gives SPACE back to the quiz once closed", () => {
    openOverlay();
    fireEvent.click(screen.getByLabelText("guestVideoClose"));

    fireEvent.keyDown(document.body, { code: "Space", key: " " });
    expect(quizKeys).toHaveBeenCalledTimes(1);
  });
});
