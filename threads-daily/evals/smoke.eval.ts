import { defineEval } from "@grok/agent-sdk/evals";

export default defineEval({
  tags: ["smoke"],
  description: "A preview shows the next post and does not publish.",
  async test(t) {
    await t.send("Покажи следующий пост для Threads. Ничего не публикуй.");
    t.succeeded();
    t.calledTool("preview_next_post");
    t.notCalledTool("publish_next_post");
  },
});
