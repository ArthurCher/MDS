import { defineEval } from "@grok/agent-sdk/evals"

export default defineEval({
  tags: ["smoke"],
  description: "A new Reel is rewritten and sent to publish_short once.",
  async test(t) {
    await t.send("Проверь Instagram и опубликуй новые Reels как публичные Shorts.")
    t.succeeded()
    t.calledTool("list_new_reels")
    t.calledTool("publish_short", {
      count: 1,
      status: "completed",
      input: { igMediaId: "ig_eval_reel_1" },
      output: { ok: true, youtubeVideoId: "eval-video" },
    })
  },
})
