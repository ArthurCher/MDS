import type { ToolContext } from "@grok/agent-sdk/tools";

import { DriveError, readQueueDocument, type DriveMcp } from "./drive.js";
import {
  emptyState,
  makassarDate,
  nextPost,
  parseQueue,
  postedOn,
  SAMPLE_DOCUMENT,
  textHash,
  THREADS_TEXT_LIMIT,
  threadsTextLength,
  type DailyState,
  type InflightRecord,
  type QueuePost,
} from "./queue.js";
import { safeThreadsDetail, threadsClient, type ThreadsClient } from "./threads.js";

const STATE_KEY = "threads-daily/state";
const INFLIGHT_MS = 3 * 60 * 1000;

type Kv = ToolContext["host"]["kv"];

export type PublishOutcome = {
  posted: boolean;
  reason?: string;
  detail?: string;
  number?: string;
  label?: string;
  threadsId?: string;
  body?: string;
  characters?: number;
  remaining?: number;
  makassarDate: string;
};

export type PreviewOutcome = {
  ok: boolean;
  reason?: string;
  detail?: string;
  number?: string;
  label?: string;
  body?: string;
  characters?: number;
  limit: number;
  fits?: boolean;
  remaining?: number;
  total?: number;
  alreadyPostedToday?: boolean;
  makassarDate: string;
};

type RunInput = {
  kv: Kv;
  mcp: DriveMcp;
  now: Date;
  purpose?: string;
  threads?: ThreadsClient;
  token?: string;
  documentText?: string;
};

function jsonState(state: DailyState): Parameters<Kv["put"]>[1] {
  return JSON.parse(JSON.stringify(state)) as Parameters<Kv["put"]>[1];
}

export function isDailyState(value: unknown): value is DailyState {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as { version?: unknown; published?: unknown };
  return record.version === 1 && Array.isArray(record.published);
}

async function loadState(kv: Kv): Promise<DailyState> {
  const stored = await kv.get(STATE_KEY);
  if (!isDailyState(stored)) {
    return emptyState();
  }
  return stored;
}

async function saveState(kv: Kv, state: DailyState): Promise<void> {
  await kv.put(STATE_KEY, jsonState(state));
}

function readFailure(error: unknown): string {
  if (error instanceof DriveError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim() !== "") {
    return error.message.slice(0, 300);
  }
  return "Could not read the Google Doc.";
}

function tokenFrom(input: RunInput): string {
  if (input.token !== undefined) {
    return input.token.trim();
  }
  return process.env.THREADS_ACCESS_TOKEN?.trim() ?? "";
}

async function loadDocument(input: RunInput): Promise<string> {
  if (input.documentText !== undefined) {
    return input.documentText;
  }
  return readQueueDocument(input.mcp);
}

function previewOf(posts: QueuePost[], state: DailyState, now: Date): PreviewOutcome {
  const day = makassarDate(now);
  const next = nextPost(posts, state);
  if (next === undefined) {
    return {
      ok: true,
      reason: "queue_empty",
      detail: "Every numbered post in the document has already been published.",
      total: posts.length,
      remaining: 0,
      alreadyPostedToday: postedOn(state, day),
      limit: THREADS_TEXT_LIMIT,
      makassarDate: day,
    };
  }
  const characters = threadsTextLength(next.body);
  const remaining = posts.filter((post) => !state.published.some((record) => record.number === post.number)).length;
  return {
    ok: true,
    number: next.number,
    label: next.label,
    body: next.body,
    characters,
    limit: THREADS_TEXT_LIMIT,
    fits: characters <= THREADS_TEXT_LIMIT,
    remaining,
    total: posts.length,
    alreadyPostedToday: postedOn(state, day),
    makassarDate: day,
  };
}

export async function previewDailyPost(input: RunInput): Promise<PreviewOutcome> {
  const day = makassarDate(input.now);
  if (input.purpose === "eval") {
    return previewOf(parseQueue(SAMPLE_DOCUMENT), emptyState(), input.now);
  }
  try {
    const posts = parseQueue(await loadDocument(input));
    const state = await loadState(input.kv);
    return previewOf(posts, state, input.now);
  } catch (error) {
    return {
      ok: false,
      reason: "drive_unavailable",
      detail: readFailure(error),
      limit: THREADS_TEXT_LIMIT,
      makassarDate: day,
    };
  }
}

function recordPublished(state: DailyState, post: QueuePost, day: string, threadsId: string): DailyState {
  return {
    version: 1,
    published: [
      ...state.published,
      {
        number: post.number,
        on: day,
        threadsId,
        textHash: textHash(post.body),
      },
    ],
  };
}

export async function publishDailyPost(input: RunInput): Promise<PublishOutcome> {
  const day = makassarDate(input.now);
  if (input.purpose === "eval") {
    return { posted: false, reason: "eval", makassarDate: day };
  }

  let posts: QueuePost[];
  try {
    posts = parseQueue(await loadDocument(input));
  } catch (error) {
    return {
      posted: false,
      reason: "drive_unavailable",
      detail: readFailure(error),
      makassarDate: day,
    };
  }

  const state = await loadState(input.kv);
  if (postedOn(state, day)) {
    return {
      posted: false,
      reason: "already_posted_today",
      detail: "A post already went out today (Asia/Makassar). The next one waits until tomorrow.",
      makassarDate: day,
    };
  }

  const post = nextPost(posts, state);
  if (post === undefined) {
    return {
      posted: false,
      reason: "queue_empty",
      detail: "Every numbered post in the document has already been published.",
      makassarDate: day,
    };
  }

  const characters = threadsTextLength(post.body);
  if (characters > THREADS_TEXT_LIMIT) {
    return {
      posted: false,
      reason: "over_limit",
      detail: `${post.number} is ${characters} characters. Threads allows ${THREADS_TEXT_LIMIT}. Shorten that post in the doc. Nothing was published, and the queue stays on this post.`,
      number: post.number,
      label: post.label,
      characters,
      makassarDate: day,
    };
  }

  const token = tokenFrom(input);
  if (token === "") {
    return {
      posted: false,
      reason: "missing_token",
      detail: "Set the THREADS_ACCESS_TOKEN secret on this deployment. Nothing was published.",
      number: post.number,
      makassarDate: day,
    };
  }

  const client = input.threads ?? threadsClient;
  const hash = textHash(post.body);
  const inflight = state.inflight;
  const sameInflight =
    inflight !== undefined && inflight.number === post.number && inflight.textHash === hash;

  if (sameInflight && inflight.containerId === undefined) {
    const age = input.now.getTime() - Date.parse(inflight.startedAt);
    if (Number.isFinite(age) && age >= 0 && age < INFLIGHT_MS) {
      return {
        posted: false,
        reason: "in_progress",
        detail: "A publish for this post is already in progress.",
        number: post.number,
        makassarDate: day,
      };
    }
  }

  try {
    let containerId = sameInflight ? inflight.containerId : undefined;
    if (containerId === undefined) {
      const recent = await client.listRecent(token);
      const existing = recent.find((item) => item.text === post.body);
      if (existing !== undefined) {
        await saveState(input.kv, recordPublished(state, post, day, existing.id));
        return {
          posted: true,
          reason: "already_on_threads",
          threadsId: existing.id,
          number: post.number,
          label: post.label,
          body: post.body,
          characters,
          makassarDate: day,
        };
      }
      const pending: InflightRecord = {
        number: post.number,
        textHash: hash,
        startedAt: input.now.toISOString(),
      };
      await saveState(input.kv, { version: 1, published: state.published, inflight: pending });
      const created = await client.createText(token, post.body);
      containerId = created.id;
      await saveState(input.kv, {
        version: 1,
        published: state.published,
        inflight: { ...pending, containerId },
      });
    }

    if (containerId === undefined) {
      throw new Error("Threads container was not created.");
    }
    const published = await client.publish(token, containerId);
    await saveState(input.kv, recordPublished(state, post, day, published.id));
    const remaining = posts.filter((item) => item.number !== post.number && !state.published.some((record) => record.number === item.number)).length;
    return {
      posted: true,
      threadsId: published.id,
      number: post.number,
      label: post.label,
      body: post.body,
      characters,
      remaining,
      makassarDate: day,
    };
  } catch (error) {
    const current = await loadState(input.kv);
    if (current.inflight?.containerId === undefined) {
      await saveState(input.kv, { version: 1, published: current.published });
    }
    return {
      posted: false,
      reason: "threads_error",
      detail: safeThreadsDetail(error),
      number: post.number,
      makassarDate: day,
    };
  }
}

export function scheduleFailure(result: PublishOutcome): string | undefined {
  if (result.posted) {
    return undefined;
  }
  if (
    result.reason === "already_posted_today" ||
    result.reason === "queue_empty" ||
    result.reason === "in_progress"
  ) {
    return undefined;
  }
  return `${result.reason ?? "failed"}: ${result.detail ?? ""}`.trim();
}
