import { createReadStream } from "node:fs"
import { open, readFile, unlink, writeFile } from "node:fs/promises"
import { request as httpsRequest } from "node:https"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const GRAPH_VERSION = "v27.0"
const ANCHOR_SHORTCODE = "DeG-HiyBBO1"
const ANCHOR_PERMALINK = "https://www.instagram.com/p/DeG-HiyBBO1/"
const DAILY_CAP = 5
const MAX_VIDEO_BYTES = 128 * 1024 * 1024
const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload"
const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const statePath = join(root, "data", "posted.json")

const summary = { anchor: ANCHOR_PERMALINK, posted: [], skipped: [], error: null }

try {
  const result = await publishDue()
  if (!result.ok) {
    summary.error = { error: result.error, detail: result.detail, missing: result.missing }
    console.log(JSON.stringify(summary, null, 2))
    process.exit(result.error === "missing_env" || result.error === "invalid_env" ? 2 : 1)
  }
  console.log(JSON.stringify(summary, null, 2))
} catch (error) {
  summary.error = { error: "publish_failed", detail: error instanceof Error ? error.message : "publish failed" }
  console.log(JSON.stringify(summary, null, 2))
  process.exit(1)
}

async function publishDue() {
  const igToken = process.env.IG_ACCESS_TOKEN?.trim() ?? ""
  if (!igToken) {
    return { ok: false, error: "missing_env", missing: ["IG_ACCESS_TOKEN"], detail: "Set IG_ACCESS_TOKEN. Do not paste it into chat." }
  }
  const account = await resolveAccount(igToken)
  if (!account.ok) return account
  const youtube = readYoutube()
  if (!youtube.ok) return youtube
  const window = await loadWindow(account, igToken)
  if (!window.ok) return window

  const state = await readState()
  const day = new Date().toISOString().slice(0, 10)
  state.uploads ??= {}
  const alreadyToday = Number(state.uploads[day] ?? 0)
  let remaining = Math.max(0, DAILY_CAP - alreadyToday)
  summary.anchor = window.anchorPermalink || ANCHOR_PERMALINK

  for (const item of window.skipped) {
    if (state.skipped[item.id] || state.posted[item.id]) continue
    state.skipped[item.id] = { reason: item.reason, at: new Date().toISOString() }
    summary.skipped.push({ permalink: item.permalink, reason: item.reason })
  }

  for (const video of window.videos) {
    if (remaining <= 0) break
    if (state.posted[video.id] || state.skipped[video.id]) continue
    if (!video.mediaUrl) {
      state.skipped[video.id] = { reason: "media_url_missing", at: new Date().toISOString() }
      summary.skipped.push({ permalink: video.permalink, reason: "media_url_missing" })
      continue
    }
    const uploaded = await uploadVideo(youtube.config, video, igToken)
    if (!uploaded.ok) {
      await writeState(state)
      return uploaded
    }
    state.posted[video.id] = { youtubeVideoId: uploaded.youtubeVideoId, at: new Date().toISOString() }
    state.uploads[day] = alreadyToday + summary.posted.length + 1
    summary.posted.push({ permalink: video.permalink, youtubeVideoId: uploaded.youtubeVideoId, title: uploaded.title })
    remaining -= 1
    await writeState(state)
  }
  await writeState(state)
  return { ok: true }
}

function readYoutube() {
  const json = process.env.YOUTUBE_OAUTH_TOKEN_JSON?.trim() ?? ""
  if (json) {
    let parsed
    try {
      parsed = JSON.parse(json)
    } catch {
      return { ok: false, error: "invalid_env", detail: "YOUTUBE_OAUTH_TOKEN_JSON is not JSON." }
    }
    const scopes = Array.isArray(parsed.scopes) ? parsed.scopes : []
    if (scopes.length > 0 && !scopes.includes(YOUTUBE_UPLOAD_SCOPE)) {
      return { ok: false, error: "invalid_env", detail: "YOUTUBE_OAUTH_TOKEN_JSON is missing the youtube.upload scope." }
    }
    if (!parsed.client_id || !parsed.client_secret || !parsed.refresh_token) {
      return { ok: false, error: "invalid_env", detail: "YOUTUBE_OAUTH_TOKEN_JSON needs client_id, client_secret, and refresh_token." }
    }
    return {
      ok: true,
      config: {
        clientId: String(parsed.client_id),
        clientSecret: String(parsed.client_secret),
        refreshToken: String(parsed.refresh_token),
      },
    }
  }
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim() ?? ""
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim() ?? ""
  const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim() ?? ""
  if (!clientId || !clientSecret || !refreshToken) {
    return {
      ok: false,
      error: "missing_env",
      missing: ["YOUTUBE_OAUTH_TOKEN_JSON"],
      detail: "Set a YouTube OAuth token with the youtube.upload scope. Do not paste it into chat.",
    }
  }
  return { ok: true, config: { clientId, clientSecret, refreshToken } }
}

async function graphGet(url, token) {
  url.searchParams.set("access_token", token)
  let res
  try {
    res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(30_000) })
  } catch (error) {
    return { ok: false, error: "instagram_http", detail: redact(error instanceof Error ? error.message : "request failed", token) }
  }
  if (res.status >= 300 && res.status < 400) return { ok: false, error: "instagram_http", detail: `http ${res.status}` }
  const text = await res.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = undefined
  }
  const message = body?.error?.message
  if (!res.ok || typeof message === "string") {
    return { ok: false, error: "instagram_http", detail: redact(typeof message === "string" ? message : `http ${res.status}`, token) }
  }
  return { ok: true, body }
}

async function resolveAccount(token) {
  const explicit = process.env.IG_USER_ID?.trim() ?? ""
  const hostPref = process.env.IG_GRAPH_HOST?.trim() || "graph.facebook.com"
  if (explicit) {
    if (!/^[0-9]{5,32}$/.test(explicit)) return { ok: false, error: "invalid_env", detail: "IG_USER_ID must be numeric." }
    const host = hostPref === "graph.instagram.com" ? "graph.instagram.com" : "graph.facebook.com"
    return { ok: true, userId: explicit, host }
  }
  const hosts = hostPref === "graph.instagram.com"
    ? ["graph.instagram.com", "graph.facebook.com"]
    : ["graph.facebook.com", "graph.instagram.com"]
  let last = { ok: false, error: "instagram_http", detail: "Could not resolve the Instagram account." }
  for (const host of hosts) {
    const found = host === "graph.instagram.com" ? await instagramMe(token) : await facebookPage(token)
    if (found.ok) return { ok: true, userId: found.userId, host }
    last = found
    if (!String(found.detail).includes("Cannot parse")) return found
  }
  return last
}

async function instagramMe(token) {
  const url = new URL(`https://graph.instagram.com/${GRAPH_VERSION}/me`)
  url.searchParams.set("fields", "id")
  const response = await graphGet(url, token)
  if (!response.ok) return response
  const id = response.body?.id
  if (!/^[0-9]{5,32}$/.test(id ?? "")) return { ok: false, error: "instagram_http", detail: "Instagram did not return an account id." }
  return { ok: true, userId: id }
}

async function facebookPage(token) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/me/accounts`)
  url.searchParams.set("fields", "instagram_business_account{id}")
  url.searchParams.set("limit", "50")
  const response = await graphGet(url, token)
  if (!response.ok) return response
  const ids = [...new Set((response.body?.data ?? []).map((item) => item?.instagram_business_account?.id).filter((id) => /^[0-9]+$/.test(id ?? "")))]
  if (ids.length === 1) return { ok: true, userId: ids[0] }
  if (ids.length === 0) return { ok: false, error: "instagram_http", detail: "No Instagram professional account is linked to the token." }
  return { ok: false, error: "ambiguous_account", detail: "Set IG_USER_ID to the account that owns the post." }
}

async function loadWindow(account, token) {
  const media = []
  let after = ""
  let found = false
  for (let page = 0; page < 20 && !found; page += 1) {
    const url = new URL(`https://${account.host}/${GRAPH_VERSION}/${account.userId}/media`)
    url.searchParams.set("fields", "id,caption,media_type,media_product_type,media_url,permalink,timestamp")
    url.searchParams.set("limit", "25")
    if (after) url.searchParams.set("after", after)
    const response = await graphGet(url, token)
    if (!response.ok) return response
    const data = Array.isArray(response.body?.data) ? response.body.data : []
    if (data.length === 0) break
    for (const item of data) {
      if (!/^[0-9]+$/.test(item?.id ?? "")) continue
      media.push(item)
      const permalink = item.permalink ?? ""
      if (permalink.includes(`/p/${ANCHOR_SHORTCODE}`) || permalink.includes(`/reel/${ANCHOR_SHORTCODE}`)) {
        found = true
        break
      }
    }
    after = response.body?.paging?.cursors?.after ?? ""
    if (!after) break
  }
  if (!found) {
    return { ok: false, error: "anchor_not_found", detail: `Shortcode ${ANCHOR_SHORTCODE} was not in the newest 500 posts.` }
  }
  const skipped = []
  const videos = []
  for (const item of [...media].reverse()) {
    if (item.media_type !== "VIDEO") {
      skipped.push({ id: item.id, permalink: item.permalink ?? "", reason: "not_a_video" })
      continue
    }
    videos.push({
      id: item.id,
      caption: item.caption ?? "",
      permalink: item.permalink ?? "",
      mediaUrl: item.media_url || null,
      productType: item.media_product_type ?? null,
    })
  }
  const anchor = media.find((item) => (item.permalink ?? "").includes(ANCHOR_SHORTCODE))
  return { ok: true, videos, skipped, anchorPermalink: anchor?.permalink ?? ANCHOR_PERMALINK }
}

async function uploadVideo(config, video, igToken) {
  const asShort = video.productType === "REELS"
  const caption = String(video.caption).replace(/\s+/g, " ").trim()
  let title = caption.slice(0, 90) || "Instagram"
  let description = String(video.caption).trim()
  if (asShort && !/#shorts\b/i.test(title)) {
    const withShorts = `${title} #Shorts`
    if (withShorts.length <= 100) title = withShorts
    else description = `#Shorts\n${description}`
  }
  const marker = `ig-media:${video.id}`
  if (!description.includes(marker)) description = `${description}\n\n${video.permalink}\n${marker}`.trim()

  const filePath = join(tmpdir(), `reels-to-shorts-${video.id}.mp4`)
  try {
    const downloaded = await download(video.mediaUrl, filePath, igToken)
    if (!downloaded.ok) return downloaded
    const access = await refreshAccessToken(config)
    if (!access.ok) return access
    return await youtubeUpload(access.accessToken, filePath, downloaded.bytes, title, description)
  } finally {
    await unlink(filePath).catch(() => undefined)
  }
}

async function download(url, filePath, secret) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, error: "download_failed", detail: "The media URL is not https." }
  }
  if (parsed.protocol !== "https:") return { ok: false, error: "download_failed", detail: "The media URL is not https." }
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) })
  const type = res.headers.get("content-type") ?? ""
  if (!res.ok || !res.body || type.startsWith("text/") || type.includes("application/json")) {
    return { ok: false, error: "download_failed", detail: `http ${res.status}` }
  }
  const handle = await open(filePath, "w")
  let bytes = 0
  try {
    const reader = res.body.getReader()
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > MAX_VIDEO_BYTES) {
        await reader.cancel()
        return { ok: false, error: "too_large", detail: `Download exceeded ${MAX_VIDEO_BYTES} bytes.` }
      }
      await handle.write(chunk.value)
    }
  } catch (error) {
    return { ok: false, error: "download_failed", detail: redact(error instanceof Error ? error.message : "download failed", secret) }
  } finally {
    await handle.close()
  }
  if (bytes < 1024) return { ok: false, error: "download_failed", detail: "The downloaded file is too small to be a video." }
  return { ok: true, bytes }
}

async function refreshAccessToken(config) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: config.refreshToken,
      grant_type: "refresh_token",
    }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok || typeof body.access_token !== "string") {
    const detail = typeof body.error_description === "string" ? body.error_description : `http ${res.status}`
    return { ok: false, error: "youtube_auth", detail: redact(detail, config.clientSecret, config.refreshToken) }
  }
  return { ok: true, accessToken: body.access_token }
}

function youtubeUpload(accessToken, filePath, size, title, description) {
  return fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(size),
      "X-Upload-Content-Type": "video/mp4",
    },
    body: JSON.stringify({
      snippet: { title, description, categoryId: "22" },
      status: { privacyStatus: "public", selfDeclaredMadeForKids: false },
    }),
  }).then(async (started) => {
    const location = started.headers.get("location") ?? ""
    if (!location) {
      const detail = (await started.text()).slice(0, 240)
      return { ok: false, error: "youtube_upload", detail: redact(`http ${started.status}: ${detail}`, accessToken) }
    }
    const uploaded = await putFile(new URL(location), filePath, size)
    let body
    try {
      body = JSON.parse(uploaded.body)
    } catch {
      body = undefined
    }
    if ((uploaded.status !== 200 && uploaded.status !== 201) || typeof body?.id !== "string") {
      return { ok: false, error: "youtube_upload", detail: redact(`http ${uploaded.status}: ${uploaded.body.slice(0, 240)}`, accessToken) }
    }
    return { ok: true, youtubeVideoId: body.id, title }
  })
}

function putFile(target, filePath, size) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        method: "PUT",
        protocol: target.protocol,
        hostname: target.hostname,
        path: `${target.pathname}${target.search}`,
        headers: { "Content-Length": size, "Content-Type": "video/mp4" },
      },
      (res) => {
        const chunks = []
        res.on("data", (chunk) => chunks.push(chunk))
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }))
      },
    )
    req.on("error", reject)
    createReadStream(filePath).on("error", reject).pipe(req)
  })
}

async function readState() {
  try {
    const parsed = JSON.parse(await readFile(statePath, "utf8"))
    parsed.posted ??= {}
    parsed.skipped ??= {}
    parsed.uploads ??= {}
    return parsed
  } catch {
    return { anchor: ANCHOR_PERMALINK, posted: {}, skipped: {}, uploads: {} }
  }
}

async function writeState(state) {
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`)
}

function redact(detail, ...secrets) {
  let out = String(detail)
  for (const secret of secrets) {
    if (secret) out = out.split(secret).join("[redacted]")
  }
  return out.slice(0, 300)
}
