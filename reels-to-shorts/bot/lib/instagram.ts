import { open } from "node:fs/promises"

import { GRAPH_VERSION, redact, type IgConfig } from "./env.js"

export type IgReel = {
  id: string
  caption: string
  permalink: string
  timestamp: string
  mediaUrl: string | null
  productType: string | null
}

export type IgFailure = {
  ok: false
  error: "instagram_http" | "download_failed" | "too_large" | "not_a_reel"
  detail: string
}

type IgMedia = {
  id: string
  caption: string
  mediaType: string
  productType: string | null
  mediaUrl: string | null
  permalink: string
  timestamp: string
}

function graphMessage(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined
  const error = (value as { error?: { message?: unknown } }).error
  return typeof error?.message === "string" ? error.message : undefined
}

async function graphGet(url: URL, config: IgConfig): Promise<{ ok: true; body: unknown } | IgFailure> {
  url.searchParams.set("access_token", config.accessToken)
  let text = ""
  let status = 0
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(30_000) })
    status = res.status
    if (status >= 300 && status < 400) {
      return { ok: false, error: "instagram_http", detail: `http ${status}` }
    }
    text = await res.text()
  } catch (error) {
    const message = error instanceof Error ? error.message : "request failed"
    return { ok: false, error: "instagram_http", detail: redact(message, [config.accessToken]) }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    parsed = undefined
  }
  const message = graphMessage(parsed)
  if (status < 200 || status >= 300 || message) {
    const detail = message ?? `http ${status}`
    return { ok: false, error: "instagram_http", detail: redact(detail, [config.accessToken]) }
  }
  return { ok: true, body: parsed }
}

function parseMedia(value: unknown): IgMedia | undefined {
  if (!value || typeof value !== "object") return undefined
  const row = value as Record<string, unknown>
  if (typeof row.id !== "string" || !/^[0-9]+$/.test(row.id)) return undefined
  return {
    id: row.id,
    caption: typeof row.caption === "string" ? row.caption : "",
    mediaType: typeof row.media_type === "string" ? row.media_type : "",
    productType: typeof row.media_product_type === "string" ? row.media_product_type : null,
    mediaUrl: typeof row.media_url === "string" && row.media_url.length > 0 ? row.media_url : null,
    permalink: typeof row.permalink === "string" ? row.permalink : "",
    timestamp: typeof row.timestamp === "string" ? row.timestamp : "",
  }
}

export function isReel(media: IgMedia): boolean {
  if (media.mediaType !== "VIDEO") return false
  if (media.productType === null) return true
  return media.productType === "REELS"
}

function toReel(media: IgMedia): IgReel {
  return {
    id: media.id,
    caption: media.caption,
    permalink: media.permalink,
    timestamp: media.timestamp,
    mediaUrl: media.mediaUrl,
    productType: media.productType,
  }
}

const FIELDS = "id,caption,media_type,media_product_type,media_url,permalink,timestamp"

export async function listRecentReels(config: IgConfig): Promise<{ ok: true; reels: IgReel[] } | IgFailure> {
  const url = new URL(`https://${config.host}/${GRAPH_VERSION}/${config.userId}/media`)
  url.searchParams.set("fields", FIELDS)
  url.searchParams.set("limit", "25")
  const response = await graphGet(url, config)
  if (!response.ok) return response
  const data = (response.body as { data?: unknown }).data
  const reels: IgReel[] = []
  if (Array.isArray(data)) {
    for (const item of data) {
      const media = parseMedia(item)
      if (media && isReel(media)) reels.push(toReel(media))
    }
  }
  return { ok: true, reels }
}

export async function getReel(config: IgConfig, id: string): Promise<{ ok: true; reel: IgReel } | IgFailure> {
  const url = new URL(`https://${config.host}/${GRAPH_VERSION}/${encodeURIComponent(id)}`)
  url.searchParams.set("fields", FIELDS)
  const response = await graphGet(url, config)
  if (!response.ok) return response
  const media = parseMedia(response.body)
  if (!media || !isReel(media)) {
    return { ok: false, error: "not_a_reel", detail: "This media is not a Reel." }
  }
  return { ok: true, reel: toReel(media) }
}

function httpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:"
  } catch {
    return false
  }
}

export async function downloadReel(
  url: string,
  filePath: string,
  maxBytes: number,
  secret: string,
): Promise<{ ok: true; bytes: number } | IgFailure> {
  if (!httpsUrl(url)) {
    return { ok: false, error: "download_failed", detail: "The media URL is not https." }
  }
  let res: Response
  try {
    res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) })
  } catch (error) {
    const message = error instanceof Error ? error.message : "download failed"
    return { ok: false, error: "download_failed", detail: redact(message, [secret]) }
  }
  const type = res.headers.get("content-type") ?? ""
  if (!res.ok || !res.body || type.startsWith("text/") || type.includes("application/json")) {
    return { ok: false, error: "download_failed", detail: `http ${res.status}` }
  }
  const declared = Number(res.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, error: "too_large", detail: `Content length ${declared} exceeds ${maxBytes}.` }
  }

  const handle = await open(filePath, "w")
  let bytes = 0
  try {
    const reader = res.body.getReader()
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > maxBytes) {
        await reader.cancel()
        return { ok: false, error: "too_large", detail: `Download exceeded ${maxBytes} bytes.` }
      }
      let offset = 0
      while (offset < chunk.value.byteLength) {
        const wrote = await handle.write(chunk.value.subarray(offset))
        if (wrote.bytesWritten <= 0) {
          return { ok: false, error: "download_failed", detail: "The download stopped before the file was written." }
        }
        offset += wrote.bytesWritten
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "download failed"
    return { ok: false, error: "download_failed", detail: redact(message, [secret]) }
  } finally {
    await handle.close()
  }
  if (bytes < 1024) {
    return { ok: false, error: "download_failed", detail: "The downloaded file is too small to be a video." }
  }
  return { ok: true, bytes }
}
