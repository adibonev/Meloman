import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { VideoClipPlayer } from "./video-clip-player";

// Host replay on the TV: R / the button restart the clip from 0 as often
// as needed, also after the timer and at reveal, and a host-started
// replay is not cut by the question timer.

const labels = { replay: "Replay (R)", play: "Play", pause: "Pause" };

function props(overrides: Partial<Parameters<typeof VideoClipPlayer>[0]> = {}) {
  return {
    playable: true,
    active: true,
    controls: labels,
    endsAtMs: 4_000,
    questionId: "q1",
    serverNowMs: 1_000,
    src: "https://example.com/clip.mp4",
    unmuteLabel: "Sound on",
    ...overrides,
  };
}

describe("VideoClipPlayer host controls", () => {
  let playSpy: jest.SpyInstance;
  let pauseSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Date, "now").mockReturnValue(1_000);
    jest
      .spyOn(window.HTMLMediaElement.prototype, "load")
      .mockImplementation(() => undefined);
    playSpy = jest
      .spyOn(window.HTMLMediaElement.prototype, "play")
      .mockImplementation(() => Promise.resolve());
    pauseSpy = jest
      .spyOn(window.HTMLMediaElement.prototype, "pause")
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  function video() {
    return document.querySelector("video") as HTMLVideoElement;
  }

  it("plays with the question before the answers open, and doesn't restart when they do", () => {
    const { rerender } = render(
      createElement(
        VideoClipPlayer,
        props({ active: false, endsAtMs: null })
      )
    );
    expect(playSpy).toHaveBeenCalledTimes(1);

    rerender(createElement(VideoClipPlayer, props()));
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("still cuts the auto-played clip when the timer ends", () => {
    render(createElement(VideoClipPlayer, props()));
    expect(playSpy).toHaveBeenCalledTimes(1);

    act(() => {
      jest.advanceTimersByTime(3_000);
    });

    expect(pauseSpy).toHaveBeenCalled();
  });

  it("replays from 0 on R, and the timer does not cut the replay", () => {
    render(createElement(VideoClipPlayer, props()));
    video().currentTime = 2;

    fireEvent.keyDown(window, { key: "r", code: "KeyR" });

    expect(video().currentTime).toBe(0);
    expect(playSpy).toHaveBeenCalledTimes(2);

    act(() => {
      jest.advanceTimersByTime(3_000);
    });
    expect(pauseSpy).not.toHaveBeenCalled();
  });

  it("replays at reveal any number of times with the button", () => {
    render(createElement(VideoClipPlayer, props({ playable: false, active: false })));
    expect(playSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Replay/ }));
    fireEvent.click(screen.getByRole("button", { name: /Replay/ }));
    fireEvent.click(screen.getByRole("button", { name: /Replay/ }));

    expect(playSpy).toHaveBeenCalledTimes(3);
  });

  it("toggles play and pause", () => {
    render(createElement(VideoClipPlayer, props({ playable: false, active: false })));
    const v = video();

    fireEvent.click(screen.getByRole("button", { name: /Play/ }));
    expect(playSpy).toHaveBeenCalledTimes(1);

    // jsdom doesn't play media: emulate the element starting.
    Object.defineProperty(v, "paused", { value: false, configurable: true });
    fireEvent.play(v);
    pauseSpy.mockClear();

    fireEvent.click(screen.getByRole("button", { name: /Pause/ }));
    expect(pauseSpy).toHaveBeenCalledTimes(1);
  });

  it("does not mute the clip when a pause interrupts play()", async () => {
    playSpy.mockImplementation(() =>
      Promise.reject(new DOMException("interrupted", "AbortError"))
    );
    render(createElement(VideoClipPlayer, props()));
    await act(async () => {});

    expect(video().muted).toBe(false);
    expect(screen.queryByRole("button", { name: "Sound on" })).toBeNull();
  });

  it("falls back to muted, with a sound-on button, when sound is blocked", async () => {
    playSpy
      .mockImplementationOnce(() =>
        Promise.reject(new DOMException("blocked", "NotAllowedError"))
      )
      .mockImplementation(() => Promise.resolve());
    render(createElement(VideoClipPlayer, props()));
    await act(async () => {});

    expect(video().muted).toBe(true);
    expect(screen.getByRole("button", { name: "Sound on" })).toBeTruthy();
  });

  it("hides the controls when no labels are given", () => {
    render(createElement(VideoClipPlayer, props({ controls: undefined })));
    expect(screen.queryByRole("button")).toBeNull();
  });
});
