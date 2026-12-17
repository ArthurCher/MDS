import { prompt } from "@grok/agent-sdk"
import { defineTool } from "@grok/agent-sdk/tools"
import * as z from "zod/v4"

import { ANCHOR_PERMALINK, ANCHOR_SHORTCODE, DAILY_CAP, EVAL_REEL_ID, readIgConfig } from "../lib/env.js"
import { listFromAnchor, type IgReel } from "../lib/instagram.js"
import { readReel, readUploadCount, utcDay, writeReel } from "../lib/store.js"

const ListedReel = z.object({
  id: z.string(),
  caption: z.string(),
  permalink: z.string(),
  timestamp: z.string(),
  productType: z.string().nullable(),
})

const ListResult = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  detail: z.string().optional(),
  missing: z.array(z.string()).optional(),
  anchor: z.string().optional(),
  dailyCapReached: z.boolean().optional(),
  remaining: z.number().optional(),
  reels: z.array(ListedReel).optional(),
  unavailable: z
    .array(z.object({ id: z.string(), permalink: z.string(), reason: z.string() }))
    .optional(),
})

type ListResult = z.infer<typeof ListResult>

function listed(reel: IgReel): z.infer<typeof ListedReel> {
  return {
    id: reel.id,
    caption: reel.caption.slice(0, 2200),
    permalink: reel.permalink,
    timestamp: reel.timestamp,
    productType: reel.productType,
  }
}

export default defineTool({
  description: prompt`
    List the owner's Instagram videos that are not on YouTube yet.
    The list starts at ${ANCHOR_PERMALINK} and includes that post plus every newer video.
    Call this before publish_short. An empty reels array means there is nothing to publish.
    unavailable entries were skipped: not_a_video, or media_url_missing when Instagram omits the file.
  `,
  inputSchema: z.object({}),
  outputSchema: ListResult,
  effect: "idempotent",
  dryRunResult: (): ListResult => ({
    ok: true,
    anchor: ANCHOR_PERMALINK,
    dailyCapReached: false,
    remaining: DAILY_CAP,
    reels: [],
    unavailable: [],
  }),
  async execute(_input, ctx): Promise<ListResult> {
    if (ctx.session.purpose === "eval") {
      return {
        ok: true,
        anchor: ANCHOR_PERMALINK,
        dailyCapReached: false,
        remaining: DAILY_CAP,
        reels: [
          {
            id: EVAL_REEL_ID,
            caption: "Закат на пляже. Короткий тест.",
            permalink: "https://www.instagram.com/reel/evalreel1/",
            timestamp: "2026-12-16T01:00:00.000Z",
            productType: "REELS",
          },
        ],
        unavailable: [],
      }
    }

    const ig = readIgConfig()
    if (!ig.ok) return { ok: false, error: ig.error, detail: ig.detail, missing: ig.missing }

    const fetched = await listFromAnchor(ig.config, ANCHOR_SHORTCODE)
    if (!fetched.ok) return { ok: false, error: fetched.error, detail: fetched.detail }

    const kv = ctx.host.kv
    const now = new Date().toISOString()
    const uploaded = await readUploadCount(kv, utcDay())
    const remaining = Math.max(0, DAILY_CAP - uploaded)
    const fresh: IgReel[] = []
    const unavailable: NonNullable<ListResult["unavailable"]> = []
    for (const item of fetched.skipped) {
      const existing = await readReel(kv, item.id)
      if (existing?.state === "blocked" || existing?.state === "posted") continue
      await writeReel(kv, item.id, { state: "blocked", at: now, reason: item.reason })
      unavailable.push(item)
    }
    for (const reel of fetched.videos) {
      const existing = await readReel(kv, reel.id)
      if (existing?.state === "posted" || existing?.state === "blocked") continue
      if (!reel.mediaUrl) {
        await writeReel(kv, reel.id, { state: "blocked", at: now, reason: "media_url_missing" })
        unavailable.push({ id: reel.id, permalink: reel.permalink, reason: "media_url_missing" })
        continue
      }
      fresh.push(reel)
    }

    return {
      ok: true,
      anchor: fetched.anchorPermalink || ANCHOR_PERMALINK,
      dailyCapReached: remaining === 0,
      remaining,
      reels: fresh.slice(0, remaining).map(listed),
      unavailable,
    }
  },
})
