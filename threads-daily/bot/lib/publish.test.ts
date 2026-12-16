import assert from "node:assert/strict";
import test from "node:test";

import type { ToolContext } from "@grok/agent-sdk/tools";

import { publishDailyPost, previewDailyPost } from "./publish.js";
import {
  makassarDate,
  parseQueue,
  SAMPLE_BODY,
  SAMPLE_DOCUMENT,
  textHash,
  threadsTextLength,
  THREADS_TEXT_LIMIT,
} from "./queue.js";
import type { ThreadsClient } from "./threads.js";

const DOC = `Threads - все посты для публикации

1/39
тренажеры | Т6. Сгибание ног в тренажере
${SAMPLE_BODY}

3/39
тренажеры | Т10. Смит и какие тренажеры можно
В ЛС постоянно одно и то же.
`;

type Kv = ToolContext["host"]["kv"];

function memoryKv(): Kv {
  const store = new Map<string, unknown>();
  return {
    async get(key) {
      return store.get(key);
    },
    async put(key, value) {
      store.set(key, value);
    },
    async delete(key) {
      store.delete(key);
    },
  } as Kv;
}

function fakeThreads(seed: { recent?: Array<{ id: string; text: string }> } = {}): ThreadsClient & {
  created: string[];
  published: string[];
} {
  const created: string[] = [];
  const published: string[] = [];
  return {
    created,
    published,
    async listRecent() {
      return seed.recent ?? [];
    },
    async createText(_token, text) {
      created.push(text);
      return { id: `container-${created.length}` };
    },
    async publish(_token, creationId) {
      published.push(creationId);
      return { id: `media-${published.length}` };
    },
  };
}

const mcp = {} as ToolContext["host"]["mcp"];
const now = new Date("2026-12-16T02:00:00.000Z");

test("parser keeps document order and drops the number and the label", () => {
  const posts = parseQueue(DOC.replace(/\n/g, "\r\n"));
  assert.deepEqual(
    posts.map((post) => post.number),
    ["1/39", "3/39"],
  );
  assert.equal(posts[0]?.label, "тренажеры | Т6. Сгибание ног в тренажере");
  assert.equal(posts[0]?.body, SAMPLE_BODY);
  assert.equal(posts[0]?.body.includes("1/39"), false);
  assert.equal(posts[0]?.body.includes("тренажеры"), false);
  assert.equal(threadsTextLength(SAMPLE_BODY) <= THREADS_TEXT_LIMIT, true);
});

test("sample document matches the post the operator asked to publish", () => {
  const posts = parseQueue(SAMPLE_DOCUMENT);
  assert.equal(posts.length, 1);
  assert.equal(posts[0]?.body, SAMPLE_BODY);
});

test("publish sends only the body and refuses a second post the same Makassar day", async () => {
  const kv = memoryKv();
  const threads = fakeThreads();
  const first = await publishDailyPost({
    kv,
    mcp,
    now,
    token: "token",
    documentText: DOC,
    threads,
  });
  assert.equal(first.posted, true);
  assert.equal(first.body, SAMPLE_BODY);
  assert.equal(first.number, "1/39");
  assert.deepEqual(threads.created, [SAMPLE_BODY]);
  assert.deepEqual(threads.published, ["container-1"]);
  assert.equal(first.makassarDate, makassarDate(now));

  const second = await publishDailyPost({
    kv,
    mcp,
    now,
    token: "token",
    documentText: DOC,
    threads,
  });
  assert.equal(second.posted, false);
  assert.equal(second.reason, "already_posted_today");
  assert.equal(threads.created.length, 1);
});

test("the next day publishes the following post in document order", async () => {
  const kv = memoryKv();
  const threads = fakeThreads();
  await publishDailyPost({
    kv,
    mcp,
    now,
    token: "token",
    documentText: DOC,
    threads,
  });
  const tomorrow = new Date("2026-12-17T02:00:00.000Z");
  const next = await publishDailyPost({
    kv,
    mcp,
    now: tomorrow,
    token: "token",
    documentText: DOC,
    threads,
  });
  assert.equal(next.posted, true);
  assert.equal(next.number, "3/39");
  assert.equal(next.body, "В ЛС постоянно одно и то же.");
});

test("a missing token does not publish and does not consume the day", async () => {
  const kv = memoryKv();
  const threads = fakeThreads();
  const blocked = await publishDailyPost({
    kv,
    mcp,
    now,
    token: "",
    documentText: DOC,
    threads,
  });
  assert.equal(blocked.reason, "missing_token");
  assert.equal(threads.created.length, 0);

  const later = await publishDailyPost({
    kv,
    mcp,
    now,
    token: "token",
    documentText: DOC,
    threads,
  });
  assert.equal(later.posted, true);
  assert.equal(later.number, "1/39");
});

test("an existing Threads post with the same text is not created again", async () => {
  const kv = memoryKv();
  const threads = fakeThreads({ recent: [{ id: "already", text: SAMPLE_BODY }] });
  const result = await publishDailyPost({
    kv,
    mcp,
    now,
    token: "token",
    documentText: DOC,
    threads,
  });
  assert.equal(result.posted, true);
  assert.equal(result.threadsId, "already");
  assert.equal(threads.created.length, 0);
  assert.equal(threads.published.length, 0);
});

test("a saved container is published instead of creating a second one", async () => {
  const kv = memoryKv();
  await kv.put("threads-daily/state", {
    version: 1,
    published: [],
    inflight: {
      number: "1/39",
      textHash: textHash(SAMPLE_BODY),
      startedAt: now.toISOString(),
      containerId: "container-saved",
    },
  });
  const threads = fakeThreads();
  const result = await publishDailyPost({
    kv,
    mcp,
    now,
    token: "token",
    documentText: DOC,
    threads,
  });
  assert.equal(result.posted, true);
  assert.equal(threads.created.length, 0);
  assert.deepEqual(threads.published, ["container-saved"]);
});

test("a post over 500 characters blocks the queue", async () => {
  const kv = memoryKv();
  const threads = fakeThreads();
  const longBody = "а".repeat(501);
  const result = await publishDailyPost({
    kv,
    mcp,
    now,
    token: "token",
    documentText: `1/39\nбаза | 1. Длинный\n${longBody}\n`,
    threads,
  });
  assert.equal(result.reason, "over_limit");
  assert.equal(threads.created.length, 0);
});

test("eval preview returns the sample body and does not read Drive", async () => {
  const preview = await previewDailyPost({
    kv: memoryKv(),
    mcp,
    now,
    purpose: "eval",
  });
  assert.equal(preview.ok, true);
  assert.equal(preview.body, SAMPLE_BODY);
  assert.equal(preview.number, "1/39");
});

test("eval publish does not call Threads", async () => {
  const threads = fakeThreads();
  const result = await publishDailyPost({
    kv: memoryKv(),
    mcp,
    now,
    purpose: "eval",
    token: "token",
    documentText: DOC,
    threads,
  });
  assert.equal(result.reason, "eval");
  assert.equal(threads.created.length, 0);
});
