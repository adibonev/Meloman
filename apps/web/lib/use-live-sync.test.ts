import { act, renderHook } from "@testing-library/react";

const refresh = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const pusher = {
  subscribe: jest.fn(() => ({ bind: jest.fn(), unbind: jest.fn() })),
  unsubscribe: jest.fn(),
  connect: jest.fn(),
  disconnect: jest.fn(),
  connection: { state: "connected", bind: jest.fn(), unbind: jest.fn() },
};
jest.mock("@/lib/pusher-client", () => ({
  PUSHER_EVENTS: { questionStarted: "question-started" },
  getPusherClient: () => pusher,
  quizChannelName: (code: string) => `quiz-${code}`,
}));

import { useLiveSync } from "./use-live-sync";

let visibility: DocumentVisibilityState = "visible";
Object.defineProperty(document, "visibilityState", {
  configurable: true,
  get: () => visibility,
});
function setVisibility(next: DocumentVisibilityState) {
  visibility = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

function apiSession(currentQuestionId: string) {
  return {
    ok: true,
    json: async () => ({
      session: { status: "active", currentQuestionId, questionEndsAt: null },
    }),
  };
}

describe("useLiveSync", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    visibility = "visible";
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("refreshes and reconnects after a long absence", () => {
    renderHook(() => useLiveSync("ABC123"));
    act(() => setVisibility("hidden"));
    act(() => jest.advanceTimersByTime(30_000));
    act(() => setVisibility("visible"));

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(pusher.disconnect).toHaveBeenCalled();
    expect(pusher.connect).toHaveBeenCalled();
  });

  it("only refreshes after a short glance away", () => {
    renderHook(() => useLiveSync("ABC123"));
    act(() => setVisibility("hidden"));
    act(() => jest.advanceTimersByTime(1_000));
    act(() => setVisibility("visible"));

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(pusher.disconnect).not.toHaveBeenCalled();
  });

  it("watchdog refreshes a screen that missed a question", async () => {
    global.fetch = jest.fn(async () => apiSession("q2")) as unknown as typeof fetch;
    renderHook(() => useLiveSync("ABC123", "active|q1|-"));

    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(global.fetch).toHaveBeenCalledWith("/api/sessions/ABC123", {
      cache: "no-store",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("watchdog leaves a current screen alone", async () => {
    global.fetch = jest.fn(async () => apiSession("q1")) as unknown as typeof fetch;
    renderHook(() => useLiveSync("ABC123", "active|q1|-"));

    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(global.fetch).toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
