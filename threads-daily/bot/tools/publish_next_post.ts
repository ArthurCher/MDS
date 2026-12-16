import { defineTool } from "@grok/agent-sdk/tools";
import * as z from "zod/v4";

import { publishDailyPost } from "../lib/publish.js";

const dryRunResult = {
  posted: false,
  reason: "dry_run",
  makassarDate: "",
};

export default defineTool({
  description:
    "Publish the next Google Doc post to Threads. Sends only the body, one post per Asia/Makassar day. Call only when the person asks to publish now.",
  effect: "write",
  dryRunResult,
  inputSchema: z.object({}),
  async execute(_input, ctx) {
    return publishDailyPost({
      kv: ctx.host.kv,
      mcp: ctx.host.mcp,
      now: ctx.now(),
      purpose: ctx.session.purpose,
    });
  },
});
