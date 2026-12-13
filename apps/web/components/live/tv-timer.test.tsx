import { act, render, screen } from "@testing-library/react";
import { formatTvTime, getCountdownDigit, TvTimer } from "./tv-timer";

// Minimal Web Audio stand-in: counts oscillators started (one per beep).
const startedOscillators = jest.fn();

class FakeAudioContext {
  state = "running";
  currentTime = 0;
  destination = {};
  resume = jest.fn(() => Promise.resolve());
  createOscillator() {
    return {
      type: "sine",
      frequency: { value: 0 },
      connect: jest.fn(),
      disconnect: jest.fn(),
      start: startedOscillators,
      stop: jest.fn(),
      onended: null,
    };
  }
  createGain() {
    return {
      gain: {
        setValueAtTime: jest.fn(),
        exponentialRampToValueAtTime: jest.fn(),
      },
      connect: jest.fn(),
      disconnect: jest.fn(),
    };
  }
}

beforeAll(() => {
  Object.defineProperty(window, "AudioContext", {
    configurable: true,
    value: FakeAudioContext,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("getCountdownDigit", () => {
  it("is 3, 2, 1 in the last three seconds", () => {
    expect(getCountdownDigit(3_000)).toBe(3);
    expect(getCountdownDigit(2_001)).toBe(3);
    expect(getCountdownDigit(2_000)).toBe(2);
    expect(getCountdownDigit(1_000)).toBe(1);
    expect(getCountdownDigit(1)).toBe(1);
  });

  it("is null before the last three seconds and at zero", () => {
    expect(getCountdownDigit(3_001)).toBeNull();
    expect(getCountdownDigit(30_000)).toBeNull();
    expect(getCountdownDigit(0)).toBeNull();
  });
});

describe("formatTvTime", () => {
  it("shows bare seconds under a minute", () => {
    expect(formatTvTime(45_000)).toBe("45");
    expect(formatTvTime(9_001)).toBe("10");
    expect(formatTvTime(0)).toBe("0");
  });

  it("shows m:ss from a minute up", () => {
    expect(formatTvTime(60_000)).toBe("1:00");
    expect(formatTvTime(90_000)).toBe("1:30");
  });
});

describe("TvTimer", () => {
  function renderTimer(endsAtMs: number, active = true) {
    return render(
      <TvTimer
        active={active}
        endedLabel="Time is up"
        endsAtMs={endsAtMs}
        label="Time left"
        serverNowMs={0}
      />
    );
  }

  it("renders nothing when inactive", () => {
    jest.spyOn(Date, "now").mockReturnValue(0);
    const { container } = renderTimer(30_000, false);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the big remaining time without a countdown overlay", () => {
    jest.spyOn(Date, "now").mockReturnValue(0);
    renderTimer(30_000);
    expect(screen.getByText("Time left")).toBeInTheDocument();
    expect(screen.getByText("30")).toBeInTheDocument();
    expect(screen.queryByTestId("tv-countdown-digit")).not.toBeInTheDocument();
    expect(startedOscillators).not.toHaveBeenCalled();
  });

  it("counts 3-2-1 with one beep per digit and no beep at zero", () => {
    jest.useFakeTimers();
    const nowSpy = jest.spyOn(Date, "now").mockReturnValue(0);
    renderTimer(5_000);

    const tick = (ms: number) =>
      act(() => {
        nowSpy.mockReturnValue(ms);
        jest.advanceTimersByTime(100);
      });

    tick(1_500); // 3.5 s left
    expect(screen.queryByTestId("tv-countdown-digit")).not.toBeInTheDocument();

    tick(2_100); // 2.9 s left
    expect(screen.getByTestId("tv-countdown-digit")).toHaveTextContent("3");
    expect(startedOscillators).toHaveBeenCalledTimes(1);

    // More ticks inside the same second must not beep again.
    tick(2_500);
    tick(2_900);
    expect(startedOscillators).toHaveBeenCalledTimes(1);

    tick(3_100);
    expect(screen.getByTestId("tv-countdown-digit")).toHaveTextContent("2");
    tick(4_100);
    expect(screen.getByTestId("tv-countdown-digit")).toHaveTextContent("1");
    expect(startedOscillators).toHaveBeenCalledTimes(3);

    tick(5_100); // time is up
    expect(screen.queryByTestId("tv-countdown-digit")).not.toBeInTheDocument();
    expect(screen.getByText("Time is up")).toBeInTheDocument();
    expect(startedOscillators).toHaveBeenCalledTimes(3);
  });
});
