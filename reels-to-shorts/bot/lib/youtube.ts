import { createReadStream } from "node:fs"
import type { IncomingMessage } from "node:http"
import { request as httpsRequest } from "node:https"

import { redact, type YoutubeConfig } from "./env.js"

export type YtFailure = {
  ok: false
  error: "youtube_auth" | "youtube_upload"
  detail: string
}

type VideoMeta = {
  title: string
  description: string
}

function tokenError(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined
  const row = value as { error_description?: unknown; error?: unknown }
  if (typeof row.error_description === "string") return row.error_description
  if (typeof row.error === "string") return row.error
  return undefined
}

export async function refreshAccessToken(config: YoutubeConfig): Promise<{ ok: true; accessToken: string } | YtFailure> {
  let text = ""
  let status = 0
  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
        grant_type: "refresh_token",
      }),
      signal: AbortSignal.timeout(30_000),
    })
    status = res.status
    text = await res.text()
  } catch (error) {
    const message = error instanceof Error ? error.message : "token request failed"
    return {
      ok: false,
      error: "youtube_auth",
      detail: redact(message, [config.clientSecret, config.refreshToken]),
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text) as unknown
  } catch {
    parsed = undefined
  }
  const accessToken =
    parsed && typeof parsed === "object" && typeof (parsed as { access_token?: unknown }).access_token === "string"
      ? (parsed as { access_token: string }).access_token
      : ""
  if (status < 200 || status >= 300 || accessToken.length === 0) {
    const detail = tokenError(parsed) ?? `http ${status}`
    return {
      ok: false,
      error: "youtube_auth",
      detail: redact(detail, [config.clientSecret, config.refreshToken, accessToken]),
    }
  }
  return { ok: true, accessToken }
}

function putFile(target: URL, filePath: string, size: number): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      {
        method: "PUT",
        protocol: target.protocol,
        hostname: target.hostname,
        path: `${target.pathname}${target.search}`,
        headers: {
          "Content-Length": size,
          "Content-Type": "video/mp4",
        },
      },
      (res: IncomingMessage) => {
        const chunks: Buffer[] = []
        res.on("data", (chunk: Buffer) => {
          chunks.push(chunk)
        })
        res.on("end", () => {
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") })
        })
      },
    )
    req.on("error", reject)
    createReadStream(filePath).on("error", reject).pipe(req)
  })
}

export async function uploadShort(
  accessToken: string,
  filePath: string,
  size: number,
  meta: VideoMeta,
): Promise<{ ok: true; youtubeVideoId: string } | YtFailure> {
  let location = ""
  try {
    const started = await fetch(
      "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Length": String(size),
          "X-Upload-Content-Type": "video/mp4",
        },
        body: JSON.stringify({
          snippet: {
            title: meta.title,
            description: meta.description,
            categoryId: "22",
          },
          status: {
            privacyStatus: "public",
            selfDeclaredMadeForKids: false,
          },
        }),
        signal: AbortSignal.timeout(30_000),
      },
    )
    location = started.headers.get("location") ?? ""
    if (location.length === 0) {
      const detail = (await started.text()).slice(0, 300)
      return { ok: false, error: "youtube_upload", detail: redact(`http ${started.status}: ${detail}`, [accessToken]) }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "upload start failed"
    return { ok: false, error: "youtube_upload", detail: redact(message, [accessToken]) }
  }

  let uploaded: { status: number; body: string }
  try {
    uploaded = await putFile(new URL(location), filePath, size)
  } catch (error) {
    const message = error instanceof Error ? error.message : "upload failed"
    return { ok: false, error: "youtube_upload", detail: redact(message, [accessToken]) }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(uploaded.body) as unknown
  } catch {
    parsed = undefined
  }
  const youtubeVideoId =
    parsed && typeof parsed === "object" && typeof (parsed as { id?: unknown }).id === "string"
      ? (parsed as { id: string }).id
      : ""
  if ((uploaded.status !== 200 && uploaded.status !== 201) || youtubeVideoId.length === 0) {
    return {
      ok: false,
      error: "youtube_upload",
      detail: redact(`http ${uploaded.status}: ${uploaded.body.slice(0, 240)}`, [accessToken]),
    }
  }
  return { ok: true, youtubeVideoId }
}
