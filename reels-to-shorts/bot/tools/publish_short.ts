import { prompt } from "@grok/agent-sdk"
import { defineTool } from "@grok/agent-sdk/tools"
import { unlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import * as z from "zod/v4"

import { shapeCopy } from "../lib/copy.js"
import { DAILY_CAP, EVAL_REEL_ID, MAX_VIDEO_BYTES, readIgConfig, readYoutubeConfig } from "../lib/env.js"
import { downloadReel, getReel } from "../lib/instagram.js"
import {
  deleteReel,
  readReel,
  readUploadCount,
  utcDay,
  writeReel,
  writeUploadCount,
} from "../lib/store.js"
import { refreshAccessToken, uploadShort } from "../lib/youtube.js"

const PublishResult = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  detail: z.string().optional(),
  missing: z.array(z.string()).optional(),
  igMediaId: z.string().optional(),
  youtubeVideoId: z.string().optional(),
  title: z.string().optional(),
  alreadyPosted: z.boolean().optional(),
  eval: z.boolean().optional(),
})

type PublishResult = z.infer<typeof PublishResult>

const LOCK_MS = 20 * 60 * 1000

function safeFileName(id: string): string {
  return join(tmpdir(), `reels-to-shorts-${id.replace(/[^A-Za-z0-9_-]/g, "")}.mp4`)
}

export default defineTool({
  description: prompt`
    Upload one Instagram Reel to the owner's YouTube channel as a public Short.
    Pass only an id returned by list_new_reels in this run.
    title is the spoken language of the caption, at most 100 characters.
    description is one to three sentences from the caption. Do not add an ig-media line; the tool appends it.
    Repeating the same igMediaId does not upload a second copy.
  `,
  inputSchema: z.object({
    igMediaId: z.string().regex(/^[A-Za-z0-9_-]{5,64}$/),
    title: z.string().min(1).max(100),
    description: z.string().max(4500).optional(),
  }),
  outputSchema: PublishResult,
  effect: "idempotent",
  dryRunResult: ({ igMediaId, title }): PublishResult => ({
    ok: true,
    igMediaId,
    title,
    youtubeVideoId: "",
    alreadyPosted: false,
  }),
  async execute({ igMediaId, title, description }, ctx): Promise<PublishResult> {
    const preview = shapeCopy(title, description ?? "", "", igMediaId)
    if (!preview.ok) return { ok: false, error: preview.error, detail: preview.detail, igMediaId }
    if (ctx.session.purpose === "eval") {
      if (igMediaId !== EVAL_REEL_ID) {
        return { ok: false, error: "unknown_media", detail: "Unknown eval reel.", igMediaId }
      }
      const shaped = shapeCopy(title, description ?? "", "https://www.instagram.com/reel/evalreel1/", igMediaId)
      if (!shaped.ok) return { ok: false, error: shaped.error, detail: shaped.detail, igMediaId }
      return {
        ok: true,
        eval: true,
        igMediaId,
        youtubeVideoId: "eval-video",
        title: shaped.title,
        alreadyPosted: false,
      }
    }
    if (igMediaId === EVAL_REEL_ID) {
      return { ok: false, error: "unknown_media", detail: "Unknown reel.", igMediaId }
    }

    const ig = readIgConfig()
    if (!ig.ok) return { ok: false, error: ig.error, detail: ig.detail, missing: ig.missing, igMediaId }
    const youtube = readYoutubeConfig()
    if (!youtube.ok) {
      return { ok: false, error: youtube.error, detail: youtube.detail, missing: youtube.missing, igMediaId }
    }

    const kv = ctx.host.kv
    const now = new Date()
    const existing = await readReel(kv, igMediaId)
    if (existing?.state === "posted" && existing.youtubeVideoId) {
      return {
        ok: true,
        igMediaId,
        youtubeVideoId: existing.youtubeVideoId,
        title: preview.title,
        alreadyPosted: true,
      }
    }
    if (existing?.state === "baseline") {
      return { ok: false, error: "baseline_ignored", detail: "This Reel predates the first run.", igMediaId }
    }
    if (existing?.state === "blocked") {
      return { ok: false, error: existing.reason ?? "media_url_missing", detail: "Instagram did not provide a video file.", igMediaId }
    }
    if (existing?.state === "uploading" && existing.exp && existing.exp > now.toISOString()) {
      return { ok: false, error: "in_progress", detail: "This Reel is already uploading.", igMediaId }
    }

    const day = utcDay(now)
    const uploadedToday = await readUploadCount(kv, day)
    if (uploadedToday >= DAILY_CAP) {
      return {
        ok: false,
        error: "daily_cap",
        detail: `The daily upload cap is ${DAILY_CAP}.`,
        igMediaId,
      }
    }

    await writeReel(kv, igMediaId, {
      state: "uploading",
      at: now.toISOString(),
      exp: new Date(now.getTime() + LOCK_MS).toISOString(),
    })

    const filePath = safeFileName(igMediaId)
    try {
      const media = await getReel(ig.config, igMediaId)
      if (!media.ok) {
        await deleteReel(kv, igMediaId)
        return { ok: false, error: media.error, detail: media.detail, igMediaId }
      }
      if (!media.reel.mediaUrl) {
        await writeReel(kv, igMediaId, {
          state: "blocked",
          at: now.toISOString(),
          reason: "media_url_missing",
        })
        return {
          ok: false,
          error: "media_url_missing",
          detail: "Instagram omitted the video file. Licensed audio is the usual cause.",
          igMediaId,
        }
      }
      const shaped = shapeCopy(title, description ?? "", media.reel.permalink, igMediaId)
      if (!shaped.ok) {
        await deleteReel(kv, igMediaId)
        return { ok: false, error: shaped.error, detail: shaped.detail, igMediaId }
      }

      const downloaded = await downloadReel(media.reel.mediaUrl, filePath, MAX_VIDEO_BYTES, ig.config.accessToken)
      if (!downloaded.ok) {
        await deleteReel(kv, igMediaId)
        return { ok: false, error: downloaded.error, detail: downloaded.detail, igMediaId }
      }

      const token = await refreshAccessToken(youtube.config)
      if (!token.ok) {
        await deleteReel(kv, igMediaId)
        return { ok: false, error: token.error, detail: token.detail, igMediaId }
      }
      const uploaded = await uploadShort(token.accessToken, filePath, downloaded.bytes, {
        title: shaped.title,
        description: shaped.description,
      })
      if (!uploaded.ok) {
        await deleteReel(kv, igMediaId)
        return { ok: false, error: uploaded.error, detail: uploaded.detail, igMediaId }
      }

      await writeReel(kv, igMediaId, {
        state: "posted",
        at: new Date().toISOString(),
        youtubeVideoId: uploaded.youtubeVideoId,
      })
      await writeUploadCount(kv, day, uploadedToday + 1)
      return {
        ok: true,
        igMediaId,
        youtubeVideoId: uploaded.youtubeVideoId,
        title: shaped.title,
        alreadyPosted: false,
      }
    } catch (error) {
      await deleteReel(kv, igMediaId)
      const message = error instanceof Error ? error.message : "publish failed"
      return { ok: false, error: "youtube_upload", detail: message.slice(0, 300), igMediaId }
    } finally {
      await unlink(filePath).catch(() => undefined)
    }
  },
})
