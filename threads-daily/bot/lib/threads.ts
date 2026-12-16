const API = "https://graph.threads.net/v1.0";

export type RecentThread = {
  id: string;
  text: string;
};

export type ThreadsClient = {
  listRecent(token: string): Promise<RecentThread[]>;
  createText(token: string, text: string): Promise<{ id: string }>;
  publish(token: string, creationId: string): Promise<{ id: string }>;
};

export class ThreadsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ThreadsError";
  }
}

export function safeThreadsDetail(error: unknown): string {
  const message = error instanceof Error ? error.message : "Threads request failed.";
  return message.replace(/access_token=[^&\s]+/gi, "access_token=redacted").slice(0, 300);
}

type ThreadsErrorBody = {
  error?: {
    message?: unknown;
    error_user_msg?: unknown;
  };
};

function errorMessage(body: unknown, status: number): string {
  if (typeof body === "object" && body !== null && "error" in body) {
    const error = (body as ThreadsErrorBody).error;
    const user = error?.error_user_msg;
    const message = error?.message;
    if (typeof user === "string" && user.trim() !== "") {
      return user;
    }
    if (typeof message === "string" && message.trim() !== "") {
      return message;
    }
  }
  return `Threads API returned ${status}.`;
}

async function threadsRequest(
  token: string,
  path: string,
  fields: Record<string, string>,
  method: "GET" | "POST",
): Promise<unknown> {
  const params = new URLSearchParams({ ...fields, access_token: token });
  const url = new URL(`${API}/${path}`);
  let response: Response;
  if (method === "GET") {
    url.search = params.toString();
    response = await fetch(url);
  } else {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
    });
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ThreadsError(errorMessage(body, response.status));
  }
  return body;
}

function idOf(body: unknown): string {
  if (typeof body === "object" && body !== null && "id" in body) {
    const id = (body as { id?: unknown }).id;
    if (typeof id === "string" && id !== "") {
      return id;
    }
  }
  throw new ThreadsError("Threads API returned no id.");
}

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export const threadsClient: ThreadsClient = {
  async listRecent(token) {
    const body = await threadsRequest(
      token,
      "me/threads",
      { fields: "id,text,timestamp", limit: "15" },
      "GET",
    );
    const data =
      typeof body === "object" && body !== null && "data" in body
        ? (body as { data?: unknown }).data
        : undefined;
    if (!Array.isArray(data)) {
      return [];
    }
    const posts: RecentThread[] = [];
    for (const item of data) {
      if (typeof item !== "object" || item === null) {
        continue;
      }
      const id = "id" in item ? item.id : undefined;
      const text = "text" in item ? item.text : undefined;
      if (typeof id === "string" && typeof text === "string") {
        posts.push({ id, text });
      }
    }
    return posts;
  },

  async createText(token, text) {
    const body = await threadsRequest(
      token,
      "me/threads",
      { media_type: "TEXT", text },
      "POST",
    );
    return { id: idOf(body) };
  },

  async publish(token, creationId) {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const body = await threadsRequest(
          token,
          "me/threads_publish",
          { creation_id: creationId },
          "POST",
        );
        return { id: idOf(body) };
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message.toLowerCase() : "";
        const retryable = message.includes("not ready") || message.includes("in_progress");
        if (!retryable || attempt === 2) {
          throw error;
        }
        await pause(2000);
      }
    }
    throw lastError instanceof Error ? lastError : new ThreadsError("Threads publish failed.");
  },
};
