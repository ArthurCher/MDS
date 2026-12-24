import type { HostKvApi, JsonObject, JsonValue } from "@grok/agent-sdk"

export type ReelState = "baseline" | "posted" | "blocked" | "uploading"

export type ReelRecord = {
  state: ReelState
  at: string
  youtubeVideoId?: string
  reason?: string
  exp?: string
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function reelKey(id: string): string {
  return `reel:${id}`
}

export function utcDay(now = new Date()): string {
  return now.toISOString().slice(0, 10)
}

export async function readReel(kv: HostKvApi, id: string): Promise<ReelRecord | undefined> {
  const value = await kv.get(reelKey(id))
  if (!isObject(value)) return undefined
  const state = value.state
  if (state !== "baseline" && state !== "posted" && state !== "blocked" && state !== "uploading") {
    return undefined
  }
  const record: ReelRecord = {
    state,
    at: typeof value.at === "string" ? value.at : new Date(0).toISOString(),
  }
  if (typeof value.youtubeVideoId === "string") record.youtubeVideoId = value.youtubeVideoId
  if (typeof value.reason === "string") record.reason = value.reason
  if (typeof value.exp === "string") record.exp = value.exp
  return record
}

export async function writeReel(kv: HostKvApi, id: string, record: ReelRecord): Promise<void> {
  const value: JsonObject = { state: record.state, at: record.at }
  if (record.youtubeVideoId) value.youtubeVideoId = record.youtubeVideoId
  if (record.reason) value.reason = record.reason
  if (record.exp) value.exp = record.exp
  await kv.put(reelKey(id), value)
}

export async function deleteReel(kv: HostKvApi, id: string): Promise<void> {
  await kv.delete(reelKey(id))
}

export async function isBootstrapped(kv: HostKvApi): Promise<boolean> {
  const value = await kv.get("bootstrap")
  return isObject(value) && value.done === true
}

export async function writeBootstrap(kv: HostKvApi, at: string, ignored: number): Promise<void> {
  await kv.put("bootstrap", { done: true, at, ignored })
}

export async function readUploadCount(kv: HostKvApi, day: string): Promise<number> {
  const value = await kv.get(`uploads:${day}`)
  if (!isObject(value) || typeof value.count !== "number" || !Number.isFinite(value.count)) return 0
  return value.count
}

export async function writeUploadCount(kv: HostKvApi, day: string, count: number): Promise<void> {
  await kv.put(`uploads:${day}`, { count })
}
