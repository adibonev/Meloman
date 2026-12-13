import { createElement, StrictMode } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { AudioClipPlayer } from "./audio-clip-player";

// The clip starts when its question opens (`listening`, before the
// question text shows), keeps playing when the answers open, and is still
// bounded by the answer timer: a shorter timer cuts playback early.
// CLAUDE.md §4.6 + memory rule project_audio_playback_cap. The clip's end
// is reported (it shows the question), and a host replay never restarts
// the flow.

type Props = Parameters<typeof AudioClipPlayer>[0];

function props(overrides: Partial<Props> = {}): Props {
  return {
    playable: true,
    active: true,
    endsAtMs: 11_000,
    questionId: "q1",
    serverNowMs: 1_000,
    signedUrl: "https://example.com/clip.mp3",
    ...overrides,
  };
}

describe("AudioClipPlayer", () => {
  let playSpy: jest.SpyInstance;
  let pauseSpy: jest.SpyInstance;
  let loadSpy: jest.SpyInstance;

  beforeEach(() => {
    loadSpy = jest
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

  function audio() {
    return document.querySelector("audio") as HTMLAudioElement;
  }

  it("starts playback when the question opens, before the answers", () => {
    render(
      createElement(
        AudioClipPlayer,
        props({ active: false, endsAtMs: null })
      )
    );

    expect(loadSpy).toHaveBeenCalled();
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("starts under StrictMode's mount / unmount / mount too", () => {
    render(
      createElement(
        StrictMode,
        null,
        createElement(AudioClipPlayer, props({ active: false, endsAtMs: null }))
      )
    );

    // The last call wins: the clip was paused by the simulated unmount,
    // so it must be played again after it.
    const lastPlay = Math.max(...playSpy.mock.invocationCallOrder);
    const lastPause = Math.max(0, ...pauseSpy.mock.invocationCallOrder);
    expect(lastPlay).toBeGreaterThan(lastPause);
  });

  it("does not restart the clip when the answers open", () => {
    jest.useFakeTimers();
    jest.spyOn(Date, "now").mockReturnValue(1_000);
    const { rerender } = render(
      createElement(
        AudioClipPlayer,
        props({ active: false, endsAtMs: null })
      )
    );

    rerender(createElement(AudioClipPlayer, props()));

    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it("pauses playback when the timer expires", () => {
    jest.useFakeTimers();
    jest.spyOn(Date, "now").mockReturnValue(1_000);

    render(createElement(AudioClipPlayer, props({ endsAtMs: 4_000 })));

    expect(pauseSpy).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(3_000);
    });

    expect(pauseSpy).toHaveBeenCalled();
  });

  it("reports the end of the clip, also after a host replay", () => {
    const onEnded = jest.fn();
    render(
      createElement(
        AudioClipPlayer,
        props({
          active: false,
          endsAtMs: null,
          onEnded,
          controls: { replay: "Replay (R)", play: "Play", pause: "Pause" },
        })
      )
    );

    fireEvent(audio(), new Event("ended"));
    expect(onEnded).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "r", code: "KeyR" });
    fireEvent(audio(), new Event("ended"));
    expect(onEnded).toHaveBeenCalledTimes(2);
  });

  it("lets the host replay with R, without the timer cutting it", () => {
    jest.useFakeTimers();
    jest.spyOn(Date, "now").mockReturnValue(1_000);

    render(
      createElement(
        AudioClipPlayer,
        props({
          endsAtMs: 4_000,
          controls: { replay: "Replay (R)", play: "Play", pause: "Pause" },
        })
      )
    );

    fireEvent.keyDown(window, { key: "r", code: "KeyR" });
    expect(playSpy).toHaveBeenCalledTimes(2);

    act(() => {
      jest.advanceTimersByTime(3_000);
    });
    expect(pauseSpy).not.toHaveBeenCalled();
  });

  it("stops when the question stops being playable, and goes on after a pause", () => {
    const { rerender } = render(
      createElement(
        AudioClipPlayer,
        props({ active: false, endsAtMs: null })
      )
    );
    expect(playSpy).toHaveBeenCalledTimes(1);

    // Mid-clip: jsdom never really plays, so say it does.
    jest.spyOn(audio(), "paused", "get").mockReturnValue(false);
    rerender(
      createElement(
        AudioClipPlayer,
        props({ playable: false, active: false, endsAtMs: null })
      )
    );
    expect(pauseSpy).toHaveBeenCalled();

    rerender(
      createElement(
        AudioClipPlayer,
        props({ active: false, endsAtMs: null })
      )
    );
    // The resume goes on with the clip.
    expect(playSpy).toHaveBeenCalledTimes(2);
  });

  it("keeps the fallback controls hidden when a pause interrupts play()", async () => {
    playSpy.mockImplementation(() =>
      Promise.reject(new DOMException("interrupted", "AbortError"))
    );
    render(createElement(AudioClipPlayer, props()));
    await act(async () => {});

    expect(audio().controls).toBe(false);
  });

  it("does not start playback when the question is not playable", () => {
    render(
      createElement(
        AudioClipPlayer,
        props({ playable: false, active: false })
      )
    );

    expect(playSpy).not.toHaveBeenCalled();
  });
});
