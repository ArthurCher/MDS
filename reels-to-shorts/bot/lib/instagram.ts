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
  error: "instagram_http" | "download_failed" | "too_large" | "not_a_video" | "anchor_not_found" | "ambiguous_account"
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
const ANCHOR_PAGES = 20

export type AnchorWindow = {
  ok: true
  userId: string
  anchorPermalink: string
  videos: IgReel[]
  skipped: { id: string; permalink: string; reason: string }[]
}

function matchesShortcode(permalink: string, shortcode: string): boolean {
  return (
    permalink.includes(`/p/${shortcode}`) ||
    permalink.includes(`/reel/${shortcode}`) ||
    permalink.includes(`/tv/${shortcode}`)
  )
}

async function resolveIgUser(config: IgConfig): Promise<{ ok: true; config: IgConfig } | IgFailure> {
  if (/^[0-9]{5,32}$/.test(config.userId)) return { ok: true, config }
  const hosts: Array<IgConfig["host"]> =
    config.host === "graph.instagram.com"
      ? ["graph.instagram.com", "graph.facebook.com"]
      : ["graph.facebook.com", "graph.instagram.com"]
  let last: IgFailure = { ok: false, error: "instagram_http", detail: "Could not resolve the Instagram account." }
  for (const host of hosts) {
    const found = host === "graph.instagram.com" ? await instagramMe(config.accessToken) : await facebookPageAccount(config.accessToken)
    if (found.ok) return { ok: true, config: { ...config, host, userId: found.userId } }
    last = found
    if (!found.detail.includes("Cannot parse")) return found
  }
  return last
}

async function instagramMe(accessToken: string): Promise<{ ok: true; userId: string } | IgFailure> {
  const url = new URL(`https://graph.instagram.com/${GRAPH_VERSION}/me`)
  url.searchParams.set("fields", "id")
  const response = await graphGet(url, { userId: "", accessToken, host: "graph.instagram.com" })
  if (!response.ok) return response
  const id = (response.body as { id?: unknown }).id
  if (typeof id !== "string" || !/^[0-9]{5,32}$/.test(id)) {
    return { ok: false, error: "instagram_http", detail: "Instagram did not return an account id." }
  }
  return { ok: true, userId: id }
}

async function facebookPageAccount(accessToken: string): Promise<{ ok: true; userId: string } | IgFailure> {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/me/accounts`)
  url.searchParams.set("fields", "instagram_business_account{id}")
  url.searchParams.set("limit", "50")
  const response = await graphGet(url, { userId: "", accessToken, host: "graph.facebook.com" })
  if (!response.ok) return response
  const data = (response.body as { data?: unknown }).data
  const ids: string[] = []
  if (Array.isArray(data)) {
    for (const item of data) {
      if (!item || typeof item !== "object") continue
      const account = (item as { instagram_business_account?: { id?: unknown } }).instagram_business_account
      if (typeof account?.id === "string" && /^[0-9]{5,32}$/.test(account.id)) ids.push(account.id)
    }
  }
  const unique = [...new Set(ids)]
  if (unique.length === 1) return { ok: true, userId: unique[0] }
  if (unique.length === 0) {
    return { ok: false, error: "instagram_http", detail: "No Instagram professional account is linked to the token's Facebook pages." }
  }
  return {
    ok: false,
    error: "ambiguous_account",
    detail: "More than one Instagram account is linked. Set IG_USER_ID to the account that owns the post.",
  }
}

export async function listFromAnchor(config: IgConfig, shortcode: string): Promise<AnchorWindow | IgFailure> {
  const resolved = await resolveIgUser(config)
  if (!resolved.ok) return resolved
  const ig = resolved.config
  const window: IgMedia[] = []
  let after = ""
  let found = false
  for (let page = 0; page < ANCHOR_PAGES && !found; page += 1) {
    const url = new URL(`https://${ig.host}/${GRAPH_VERSION}/${ig.userId}/media`)
    url.searchParams.set("fields", FIELDS)
    url.searchParams.set("limit", "25")
    if (after) url.searchParams.set("after", after)
    const response = await graphGet(url, ig)
    if (!response.ok) return response
    const body = response.body as { data?: unknown; paging?: { cursors?: { after?: unknown } } }
    const data = Array.isArray(body.data) ? body.data : []
    if (data.length === 0) break
    for (const item of data) {
      const media = parseMedia(item)
      if (!media) continue
      window.push(media)
      if (matchesShortcode(media.permalink, shortcode)) {
        found = true
        break
      }
    }
    const cursor = body.paging?.cursors?.after
    after = typeof cursor === "string" ? cursor : ""
    if (!after) break
  }
  if (!found) {
    return {
      ok: false,
      error: "anchor_not_found",
      detail: `No media with shortcode ${shortcode} in the newest ${ANCHOR_PAGES * 25} posts.`,
    }
  }
  const skipped: AnchorWindow["skipped"] = []
  const videos: IgReel[] = []
  for (const media of [...window].reverse()) {
    if (media.mediaType !== "VIDEO") {
      skipped.push({ id: media.id, permalink: media.permalink, reason: "not_a_video" })
      continue
    }
    videos.push(toReel(media))
  }
  const anchor = window.find((media) => matchesShortcode(media.permalink, shortcode))
  return { ok: true, userId: ig.userId, anchorPermalink: anchor?.permalink ?? "", videos, skipped }
}

export async function getReel(config: IgConfig, id: string): Promise<{ ok: true; reel: IgReel } | IgFailure> {
  const url = new URL(`https://${config.host}/${GRAPH_VERSION}/${encodeURIComponent(id)}`)
  url.searchParams.set("fields", FIELDS)
  const response = await graphGet(url, config)
  if (!response.ok) return response
  const media = parseMedia(response.body)
  if (!media || media.mediaType !== "VIDEO") {
    return { ok: false, error: "not_a_video", detail: "This media is not a video." }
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
