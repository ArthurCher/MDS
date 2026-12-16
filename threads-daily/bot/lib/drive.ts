import type { ToolContext } from "@grok/agent-sdk/tools";

export const QUEUE_DOC_ID = "1b1PpehfKEg-v6_uI5qHGbckhfKIx2H0WWvuOt3GxyT8";
const CONNECTION = "drive";

export type DriveMcp = ToolContext["host"]["mcp"];

export class DriveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DriveError";
  }
}

type McpText = {
  content: Array<{ type: string; text?: string }>;
  isError?: boolean;
  structuredContent?: { [key: string]: unknown };
};

export function documentText(result: McpText): string {
  const structured = result.structuredContent?.content;
  if (typeof structured === "string" && structured.trim() !== "") {
    return structured;
  }
  const chunks: string[] = [];
  for (const part of result.content) {
    if (part.type === "text" && typeof part.text === "string") {
      chunks.push(part.text);
    }
  }
  const joined = chunks.join("\n").trim();
  if (joined.startsWith("{")) {
    try {
      const parsed = JSON.parse(joined) as { content?: unknown };
      if (typeof parsed.content === "string") {
        return parsed.content;
      }
    } catch {
      // The tool returned plain text, not a JSON envelope.
    }
  }
  return joined;
}

export async function readQueueDocument(mcp: DriveMcp): Promise<string> {
  if (!mcp.names().includes(CONNECTION)) {
    throw new DriveError(
      "Google Drive is not connected on this agent. Connect it for the deployed agent, then try again.",
    );
  }
  const tools = await mcp.listTools(CONNECTION);
  const reader = tools.find((tool) => tool.name === "read_file");
  if (reader === undefined) {
    const names = tools.map((tool) => tool.name).join(", ") || "(none)";
    throw new DriveError(
      `The Google Drive connection has no read_file tool. Visible tools: ${names}. The connector name on this agent is Google-drive.`,
    );
  }
  const result = await mcp.callTool(CONNECTION, reader.name, {
    fileId: QUEUE_DOC_ID,
    format: "plain",
  });
  if (result.isError) {
    throw new DriveError(documentText(result).slice(0, 300) || "Google Drive read failed.");
  }
  const text = documentText(result);
  if (text.trim() === "") {
    throw new DriveError("The Google Doc came back empty.");
  }
  return text;
}
