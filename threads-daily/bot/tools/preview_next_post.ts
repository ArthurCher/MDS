import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

import { previewDailyPost } from "../lib/publish.js";

export default defineTool({
  description:
    "Show the next Threads post from the Google Doc. Returns the body only in `body`. Does not publish.",
  effect: "read",
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    return previewDailyPost({
      kv: ctx.host.kv,
      mcp: ctx.host.mcp,
      now: ctx.now(),
      purpose: ctx.session.purpose,
    });
  },
});
