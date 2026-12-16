import { createHash } from "node:crypto";

/** Threads rejects a text post above this length. Emoji count as UTF-8 bytes. */
export const THREADS_TEXT_LIMIT = 500;

/** 10:00 in Asia/Makassar. Makassar is UTC+8 and does not observe daylight saving. */
export const DAILY_CRON_UTC = "0 2 * * *";

const MAKASSAR_OFFSET_MS = 8 * 60 * 60 * 1000;
const NUMBER_LINE = /^(\d+)\/(\d+)$/;

export const SAMPLE_BODY =
  "Сгибание ног лежа/сидя часто советуют как «безопасно для спины». И тут же пишут: после него тянет поясницу. Иногда дело в амплитуде и в том, что вы тянете нерв, а не просто бицепс бедра. Вам сгибание ног помогает задней поверхности-или отдает в поясницу?";

export const SAMPLE_DOCUMENT = `1/39
тренажеры | Т6. Сгибание ног в тренажере
${SAMPLE_BODY}
`;

export type QueuePost = {
  number: string;
  label: string;
  body: string;
};

export type PublishedRecord = {
  number: string;
  on: string;
  threadsId: string;
  textHash: string;
};

export type InflightRecord = {
  number: string;
  textHash: string;
  startedAt: string;
  containerId?: string;
};

export type DailyState = {
  version: 1;
  published: PublishedRecord[];
  inflight?: InflightRecord;
};

export function emptyState(): DailyState {
  return { version: 1, published: [] };
}

export function makassarDate(now: Date): string {
  return new Date(now.getTime() + MAKASSAR_OFFSET_MS).toISOString().slice(0, 10);
}

export function textHash(body: string): string {
  return createHash("sha256").update(body).digest("hex");
}

/**
 * Meta counts each emoji (non-BMP scalar) as its UTF-8 byte length and every
 * other character as 1. Cyrillic is one character even though it is two bytes.
 */
export function threadsTextLength(text: string): number {
  let length = 0;
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    length += codePoint > 0xffff ? Buffer.byteLength(char, "utf8") : 1;
  }
  return length;
}

export function parseQueue(raw: string): QueuePost[] {
  const lines = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const posts: QueuePost[] = [];
  let index = 0;
  while (index < lines.length) {
    const numberMatch = lines[index]?.trim().match(NUMBER_LINE);
    if (!numberMatch) {
      index += 1;
      continue;
    }
    const number = `${numberMatch[1]}/${numberMatch[2]}`;
    index += 1;
    while (index < lines.length && lines[index]?.trim() === "") {
      index += 1;
    }
    if (index >= lines.length) {
      break;
    }
    const heading = lines[index]?.trim() ?? "";
    if (NUMBER_LINE.test(heading)) {
      continue;
    }
    let label = "";
    const bodyLines: string[] = [];
    if (heading.includes("|")) {
      label = heading;
      index += 1;
    }
    while (index < lines.length && !NUMBER_LINE.test(lines[index]?.trim() ?? "")) {
      bodyLines.push(lines[index] ?? "");
      index += 1;
    }
    const body = bodyLines.join("\n").trim().replace(/\n{3,}/g, "\n\n");
    if (body === "") {
      continue;
    }
    posts.push({ number, label, body });
  }
  return posts;
}

export function nextPost(posts: QueuePost[], state: DailyState): QueuePost | undefined {
  const done = new Set(state.published.map((record) => record.number));
  return posts.find((post) => !done.has(post.number));
}

export function postedOn(state: DailyState, day: string): boolean {
  return state.published.some((record) => record.on === day);
}
