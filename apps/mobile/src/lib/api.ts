import Constants from "expo-constants";
import { getToken } from "./auth";

/**
 * Base URL of the Meloman web API. Set via app.json → expo.extra.apiBaseUrl
 * (LAN IP in dev so a real phone/emulator can reach the dev machine; the
 * Vercel URL in production). EXPO_PUBLIC_API_BASE_URL overrides it.
 */
function baseUrl(): string {
  return (
    process.env.EXPO_PUBLIC_API_BASE_URL ||
    (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined) ||
    "http://localhost:3000"
  );
}

export type ApiError = { code: string; message: string };

async function request<T>(
  path: string,
  options: { method?: string; body?: unknown; auth?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.auth) {
    const token = await getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl()}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const json = (await res.json().catch(() => null)) as
    | (T & { error?: ApiError })
    | null;

  if (!res.ok || !json) {
    const err = json?.error;
    throw new Error(err?.message ?? `Request failed (${res.status})`);
  }
  return json;
}

// --- Endpoints (the Phase 1 REST surface) ---

export type StoryListItem = {
  slug: string;
  title: string;
  subtitle: string | null;
  artistName: string | null;
  readingTimeMinutes: number;
};

export function listStories() {
  return request<{ stories: StoryListItem[] }>("/api/stories");
}

export type StoryDetail = StoryListItem & {
  body: string;
  youtubeUrl: string | null;
  spotifyUri: string | null;
};

export function getStory(slug: string) {
  return request<{ story: StoryDetail }>(
    `/api/stories/${encodeURIComponent(slug)}`
  );
}

export type DailyToday = {
  daily: {
    contentType: "song_of_day" | "mystery_artist";
    contentDate: string;
    payload: Record<string, unknown>;
  } | null;
};

export function getDailyToday() {
  return request<DailyToday>("/api/daily/today");
}

export type LoginResult = {
  token: string;
  user: { id: string; email: string; name: string; role: string };
};

export function mobileLogin(email: string, password: string) {
  return request<LoginResult>("/api/auth/mobile-login", {
    method: "POST",
    body: { email, password },
  });
}

// Anonymous quiz entry — no account. Mints a throwaway player tied to a
// joinable session and returns a bearer token. Guests earn no XP/prizes.
export function guestLogin(displayName: string, code: string) {
  return request<LoginResult>("/api/auth/guest", {
    method: "POST",
    body: { displayName, code },
  });
}

// Registration: returns a token (auto sign-in) when email verification
// isn't enforced, or { pending: true } when a confirmation mail was sent.
export type RegisterResult = Partial<LoginResult> & { pending?: boolean };

export function mobileRegister(
  email: string,
  password: string,
  displayName: string
) {
  return request<RegisterResult>("/api/auth/register", {
    method: "POST",
    body: { email, password, displayName },
  });
}

export type PodiumEntry = { name: string; score: number; emoji: string };

export type EventItem = {
  id: string;
  quizTitle: string;
  venue: string | null;
  host: string;
  startMs: number;
  bucket: "upcoming" | "live" | "past";
  podium?: PodiumEntry[];
};

export function listEvents() {
  return request<{ upcoming: EventItem[]; past: EventItem[] }>(
    "/api/events"
  );
}

export type DailyArchiveItem = {
  contentDate: string;
  contentType: "song_of_day" | "mystery_artist";
  label: string | null;
};

export function listDailyArchive(page = 1) {
  return request<{
    items: DailyArchiveItem[];
    page: number;
    totalPages: number;
  }>(`/api/daily/archive?page=${page}`);
}

export type Progress = {
  progress: {
    totalXp: number;
    streak: number;
    badges: { slug: string; name: string }[];
  };
};

export function getProgress() {
  return request<Progress>("/api/users/me/progress", { auth: true });
}

export type SessionState = {
  session: {
    id: string;
    status: string;
    currentQuestionId: string | null;
  };
  serverNow: number;
};

export function getSession(code: string) {
  return request<SessionState>(
    `/api/sessions/${encodeURIComponent(code)}`,
    { auth: true }
  );
}

// --- Live quiz (native player) ---

export type PlayTeam = {
  id: string;
  name: string;
  color: string;
  avatarEmoji: string;
  totalScore: number;
  isActive: boolean;
};

export type PlayQuestion = {
  id: string;
  questionType:
    | "multiple_choice"
    | "open_text"
    | "audio"
    | "image_reveal"
    | "lyric_blank"
    | "decade";
  questionText: string;
  options: string[];
  maxPoints: number;
  timeLimitSeconds: number;
  blankCount: number;
  signedImageUrl: string | null;
  mediaBlurPx: number | null;
  mediaAttribution: string | null;
  correctAnswerLabel: string | null;
};

export type PlayState = {
  status:
    | "lobby"
    // The question is on screen but not answerable yet (web two-step flow).
    | "listening"
    | "reading"
    | "active"
    | "reveal"
    | "between_rounds"
    | "paused"
    | "finished";
  quizTheme: "modern" | "vintage" | "neon";
  serverNowMs: number;
  timerEndsAtMs: number | null;
  joinable: boolean;
  myTeam: {
    id: string;
    name: string;
    color: string;
    avatarEmoji: string;
    isCaptain: boolean;
  } | null;
  teams: PlayTeam[];
  members: { id: string; name: string; isCaptain: boolean; isYou: boolean }[];
  question: PlayQuestion | null;
  hasSubmitted: boolean;
  teamResult: {
    isCorrect: boolean;
    pointsAwarded: number;
    submittedAnswer: unknown;
  } | null;
  isEliminated: boolean;
  cutoffApplied: boolean;
  // Mid-block the server keeps the answer and the result back until the
  // block's last part. Optional: older servers don't send it.
  blockResultsHidden?: boolean;
  // After the block's last part: its correct answers and each team's
  // block points. Optional: older servers don't send it.
  blockSummary?: BlockSummary | null;
};

export type BlockSummary = {
  maxPoints: number;
  parts: {
    index: number;
    questionText: string;
    correctAnswerLabel: string | null;
    correctByTeam: Record<string, boolean>;
  }[];
  teams: {
    id: string;
    name: string;
    color: string;
    avatarEmoji: string;
    points: number;
  }[];
};

export function getPlayState(code: string) {
  return request<PlayState>(
    `/api/sessions/${encodeURIComponent(code)}/play`,
    { auth: true }
  );
}

export function createTeam(
  code: string,
  name: string,
  deviceFingerprint: string
) {
  return request<{ ok: true; teamId: string }>(
    `/api/sessions/${encodeURIComponent(code)}/teams`,
    {
      method: "POST",
      auth: true,
      body: { action: "create", name, deviceFingerprint },
    }
  );
}

export function joinTeam(
  code: string,
  teamId: string,
  deviceFingerprint: string
) {
  return request<{ ok: true; teamId: string }>(
    `/api/sessions/${encodeURIComponent(code)}/teams`,
    {
      method: "POST",
      auth: true,
      body: { action: "join", teamId, deviceFingerprint },
    }
  );
}

// Payload mirrors the server's submitAnswerSchema discriminated union.
export type SubmitAnswerPayload =
  | { questionType: "multiple_choice"; optionIndex: number }
  | { questionType: "open_text"; textAnswer: string }
  | { questionType: "audio"; textAnswer: string }
  | { questionType: "image_reveal"; textAnswer: string }
  | { questionType: "lyric_blank"; lyricAnswers: string[] }
  | { questionType: "decade"; decade: number; year: number };

export function submitAnswer(code: string, payload: SubmitAnswerPayload) {
  return request<{ ok: true }>(
    `/api/sessions/${encodeURIComponent(code)}/answer`,
    { method: "POST", auth: true, body: payload }
  );
}
