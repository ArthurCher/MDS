import { defineSchedule } from "@grok/agent-sdk/schedules";

import { publishDailyPost, scheduleFailure } from "../lib/publish.js";
import { DAILY_CRON_UTC } from "../lib/queue.js";

export default defineSchedule({
  // 02:00 UTC is 10:00 in Asia/Makassar.
  cron: DAILY_CRON_UTC,
  async run({ host }) {
    const result = await publishDailyPost({
      kv: host.kv,
      mcp: host.mcp,
      now: new Date(),
    });
    const failure = scheduleFailure(result);
    if (failure !== undefined) {
      throw new Error(failure);
    }
  },
});
