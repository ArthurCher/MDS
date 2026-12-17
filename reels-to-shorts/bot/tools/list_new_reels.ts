import { prompt } from "@grok/agent-sdk"
import { defineTool } from "@grok/agent-sdk/tools"
import * as z from "zod/v4"

import { DAILY_CAP, EVAL_REEL_ID, readIgConfig } from "../lib/env.js"
import { listRecentReels, type IgReel } from "../lib/instagram.js"
import {
  isBootstrapped,
  readReel,
  readUploadCount,
  utcDay,
  writeBootstrap,
  writeReel,
} from "../lib/store.js"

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
  bootstrapped: z.boolean().optional(),
  dailyCapReached: z.boolean().optional(),
  remaining: z.number().optional(),
  ignored: z.number().optional(),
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
    List the owner's Instagram Reels that are not on YouTube yet.
    Call this before publish_short. An empty reels array means there is nothing to publish.
    bootstrapped true means this is the first successful read: existing Reels were remembered and must not be posted.
    unavailable entries have no downloadable file, usually because the Reel uses licensed audio.
  `,
  inputSchema: z.object({}),
  outputSchema: ListResult,
  effect: "idempotent",
  dryRunResult: (): ListResult => ({
    ok: true,
    bootstrapped: false,
    dailyCapReached: false,
    remaining: DAILY_CAP,
    reels: [],
    unavailable: [],
  }),
  async execute(_input, ctx): Promise<ListResult> {
    if (ctx.session.purpose === "eval") {
      return {
        ok: true,
        bootstrapped: false,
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

    const fetched = await listRecentReels(ig.config)
    if (!fetched.ok) return { ok: false, error: fetched.error, detail: fetched.detail }

    const kv = ctx.host.kv
    const now = new Date().toISOString()
    const uploaded = await readUploadCount(kv, utcDay())
    const remaining = Math.max(0, DAILY_CAP - uploaded)

    if (!(await isBootstrapped(kv))) {
      for (const reel of fetched.reels) {
        if (!(await readReel(kv, reel.id))) {
          await writeReel(kv, reel.id, { state: "baseline", at: now })
        }
      }
      await writeBootstrap(kv, now, fetched.reels.length)
      return {
        ok: true,
        bootstrapped: true,
        dailyCapReached: false,
        remaining,
        ignored: fetched.reels.length,
        reels: [],
        unavailable: [],
      }
    }

    const fresh: IgReel[] = []
    const unavailable: NonNullable<ListResult["unavailable"]> = []
    const ordered = [...fetched.reels].sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    for (const reel of ordered) {
      if (await readReel(kv, reel.id)) continue
      if (!reel.mediaUrl) {
        await writeReel(kv, reel.id, { state: "blocked", at: now, reason: "media_url_missing" })
        unavailable.push({ id: reel.id, permalink: reel.permalink, reason: "media_url_missing" })
        continue
      }
      fresh.push(reel)
    }

    return {
      ok: true,
      bootstrapped: false,
      dailyCapReached: remaining === 0,
      remaining,
      reels: fresh.slice(0, remaining).map(listed),
      unavailable,
    }
  },
})
