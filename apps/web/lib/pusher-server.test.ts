/** @jest-environment node */
const mockTrigger = jest.fn();
const mockPusher = jest.fn((options: unknown) => {
  void options;
  return { trigger: mockTrigger };
});

jest.mock("server-only", () => ({}));
jest.mock("pusher", () => ({
  __esModule: true,
  default: function Pusher(options: unknown) {
    return mockPusher(options);
  },
}));

// Imported after the mocks are set up (imports are hoisted above them).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { broadcast, PUSHER_TIMEOUT_MS } = require("./pusher-server");

beforeAll(() => {
  process.env.PUSHER_APP_ID = "app";
  process.env.PUSHER_KEY = "key";
  process.env.PUSHER_SECRET = "secret";
});

describe("broadcast", () => {
  it("gives every request to Pusher a timeout", async () => {
    mockTrigger.mockResolvedValueOnce({});
    await broadcast("quiz-ABC123", "question-started", {});

    expect(mockPusher).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: PUSHER_TIMEOUT_MS })
    );
  });

  it("settles when Pusher fails, so the host action still returns", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    mockTrigger.mockRejectedValueOnce(new Error("aborted"));

    await expect(
      broadcast("quiz-ABC123", "question-started", {})
    ).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});
