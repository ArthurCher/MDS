import { defineConnection } from "@grok/agent-sdk/connections";

// Host-only so the model cannot call Drive. The filename is the connection
// name (`drive`). `credentials` stays unset: on a host connection that is the
// shared Deployed Agents sign-in, which a schedule can use with nobody in the turn.
export default defineConnection({
  cursorAccount: true,
  servers: ["Google-drive"],
  tools: ["read_file"],
  description: "Read the Threads queue Google Doc.",
});
