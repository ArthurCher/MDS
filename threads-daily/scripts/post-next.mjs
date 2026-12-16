import { createHash } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";

const DOC_FALLBACK = "/tmp/threads-doc.txt";
const STATE_PATH = process.env.THREADS_STATE_PATH || "/cursor/stores/self/threads-queue.json";
const LIMIT = 500;
const OFFSET_MS = 8 * 60 * 60 * 1000;
const NUMBER_LINE = /^(\d+)\/(\d+)$/;
const API = "https://graph.threads.net/v1.0";

function makassarDate(now = new Date()) {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

function threadsLength(text) {
  let length = 0;
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    length += codePoint > 0xffff ? Buffer.byteLength(char, "utf8") : 1;
  }
  return length;
}

function parseQueue(raw) {
  const lines = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const posts = [];
  let index = 0;
  while (index < lines.length) {
    const numberMatch = lines[index]?.trim().match(NUMBER_LINE);
    if (!numberMatch) {
      index += 1;
      continue;
    }
    const number = `${numberMatch[1]}/${numberMatch[2]}`;
    index += 1;
    while (index < lines.length && lines[index]?.trim() === "") index += 1;
    if (index >= lines.length) break;
    const heading = lines[index]?.trim() ?? "";
    if (NUMBER_LINE.test(heading)) continue;
    let label = "";
    const bodyLines = [];
    if (heading.includes("|")) {
      label = heading;
      index += 1;
    }
    while (index < lines.length && !NUMBER_LINE.test(lines[index]?.trim() ?? "")) {
      bodyLines.push(lines[index] ?? "");
      index += 1;
    }
    const body = bodyLines.join("\n").trim().replace(/\n{3,}/g, "\n\n");
    if (body !== "") posts.push({ number, label, body });
  }
  return posts;
}

function loadState() {
  if (!existsSync(STATE_PATH)) return { version: 1, published: [] };
  const parsed = JSON.parse(readFileSync(STATE_PATH, "utf8"));
  if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.published)) {
    return { version: 1, published: [] };
  }
  return parsed;
}

function saveState(state) {
  mkdirSync(dirname(STATE_PATH), { recursive: true });
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

function readDocument() {
  const fileArg = process.argv.find((arg) => arg.startsWith("--file="));
  if (fileArg) return readFileSync(fileArg.slice("--file=".length), "utf8");
  if (!process.stdin.isTTY) return readFileSync(0, "utf8");
  if (existsSync(DOC_FALLBACK)) return readFileSync(DOC_FALLBACK, "utf8");
  throw new Error("Pass the Google Doc text on stdin or with --file=PATH.");
}

async function threadsRequest(token, path, fields, method) {
  const params = new URLSearchParams({ ...fields, access_token: token });
  const url = new URL(`${API}/${path}`);
  let response;
  if (method === "GET") {
    url.search = params.toString();
    response = await fetch(url);
  } else {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
    });
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body?.error?.error_user_msg || body?.error?.message || `Threads API returned ${response.status}.`;
    throw new Error(String(message).replace(/access_token=[^&\s]+/gi, "access_token=redacted"));
  }
  return body;
}

const dryRun = process.argv.includes("--dry-run");
const day = makassarDate();
const posts = parseQueue(readDocument());
const state = loadState();
const done = new Set(state.published.map((record) => record.number));

if (state.published.some((record) => record.on === day)) {
  console.log(JSON.stringify({ posted: false, reason: "already_posted_today", makassarDate: day }));
  process.exit(0);
}

const post = posts.find((item) => !done.has(item.number));
if (!post) {
  console.log(JSON.stringify({ posted: false, reason: "queue_empty", total: posts.length, makassarDate: day }));
  process.exit(0);
}

const characters = threadsLength(post.body);
if (characters > LIMIT) {
  console.log(JSON.stringify({
    posted: false,
    reason: "over_limit",
    number: post.number,
    characters,
    limit: LIMIT,
    makassarDate: day,
  }));
  process.exit(3);
}

if (dryRun) {
  console.log(JSON.stringify({
    posted: false,
    reason: "dry_run",
    number: post.number,
    label: post.label,
    characters,
    remaining: posts.filter((item) => !done.has(item.number)).length,
    body: post.body,
    makassarDate: day,
  }));
  process.exit(0);
}

const token = process.env.THREADS_ACCESS_TOKEN?.trim() ?? "";
if (token === "") {
  console.log(JSON.stringify({ posted: false, reason: "missing_token", number: post.number, makassarDate: day }));
  process.exit(2);
}

const recent = await threadsRequest(token, "me/threads", { fields: "id,text", limit: "15" }, "GET");
const existing = Array.isArray(recent?.data) ? recent.data.find((item) => item.text === post.body) : undefined;
let threadsId = existing?.id;
if (!threadsId) {
  const created = await threadsRequest(token, "me/threads", { media_type: "TEXT", text: post.body }, "POST");
  const published = await threadsRequest(token, "me/threads_publish", { creation_id: created.id }, "POST");
  threadsId = published.id;
}

state.published.push({
  number: post.number,
  on: day,
  threadsId,
  textHash: createHash("sha256").update(post.body).digest("hex"),
});
saveState(state);
console.log(JSON.stringify({
  posted: true,
  number: post.number,
  threadsId,
  characters,
  makassarDate: day,
  alreadyOnThreads: Boolean(existing),
}));
