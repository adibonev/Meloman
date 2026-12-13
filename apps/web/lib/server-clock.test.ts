import { act, renderHook } from "@testing-library/react";
import {
  clockSample,
  pickBestSample,
  useServerClockOffset,
} from "./server-clock";

// The measured offset is module state shared by every countdown on a page,
// so the hook tests run in order: unreachable server first (nothing
// measured yet), then a successful measurement.
async function flushSync() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("server clock", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("measures the offset against the middle of the request", () => {
    // Phone clock 30 s behind: sent at 1000, server says 31_050, back at 1100.
    expect(clockSample(1_000, 31_050, 1_100)).toEqual({
      offsetMs: 30_000,
      rttMs: 100,
    });
  });

  it("keeps the fastest sample and ignores useless ones", () => {
    expect(
      pickBestSample([
        { offsetMs: 500, rttMs: 900 },
        { offsetMs: 40, rttMs: 60 },
        { offsetMs: 9_000, rttMs: 5_000 },
      ])
    ).toEqual({ offsetMs: 40, rttMs: 60 });
    expect(pickBestSample([{ offsetMs: 1, rttMs: 10_000 }])).toBeNull();
    expect(pickBestSample([])).toBeNull();
  });

  it("keeps the render offset when the server can't be reached", async () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    const { result } = renderHook(() => useServerClockOffset(-1_234));
    await flushSync();
    expect(result.current).toBe(-1_234);
  });

  it("uses the render offset first, then the measured one", async () => {
    // Phone clock 30 s ahead of the server; every request takes 100 ms.
    let phoneNow = 1_000_000;
    jest.spyOn(Date, "now").mockImplementation(() => phoneNow);
    global.fetch = jest.fn(async () => {
      phoneNow += 50;
      const serverNow = phoneNow - 30_000;
      phoneNow += 50;
      return { ok: true, json: async () => ({ now: serverNow }) };
    }) as unknown as typeof fetch;

    const { result } = renderHook(() => useServerClockOffset(-28_000));
    // Before the measurement: whatever the page render said.
    expect(result.current).toBe(-28_000);

    await flushSync();
    expect(result.current).toBe(-30_000);
    expect(global.fetch).toHaveBeenCalledWith("/api/time", { cache: "no-store" });
  });
});
