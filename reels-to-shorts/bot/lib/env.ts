export const DAILY_CAP = 1
export const MAX_VIDEO_BYTES = 128 * 1024 * 1024
export const GRAPH_VERSION = "v27.0"
export const EVAL_REEL_ID = "ig_eval_reel_1"
export const ANCHOR_SHORTCODE = "DeG-HiyBBO1"
export const ANCHOR_PERMALINK = "https://www.instagram.com/p/DeG-HiyBBO1/"

export type GraphHost = "graph.facebook.com" | "graph.instagram.com"

export type IgConfig = {
  userId: string
  accessToken: string
  host: GraphHost
}

export type YoutubeConfig = {
  clientId: string
  clientSecret: string
  refreshToken: string
}

export type EnvFailure = {
  ok: false
  error: "missing_env" | "invalid_env"
  missing?: string[]
  detail: string
}

export function readIgConfig(): { ok: true; config: IgConfig } | EnvFailure {
  const userId = process.env.IG_USER_ID?.trim() ?? ""
  const accessToken = process.env.IG_ACCESS_TOKEN?.trim() ?? ""
  if (!accessToken) {
    return {
      ok: false,
      error: "missing_env",
      missing: ["IG_ACCESS_TOKEN"],
      detail: "Set IG_ACCESS_TOKEN on the agent. Do not paste tokens into chat.",
    }
  }
  if (userId && !/^[0-9]{5,32}$/.test(userId)) {
    return {
      ok: false,
      error: "invalid_env",
      detail: "IG_USER_ID must be the numeric Instagram professional account id.",
    }
  }
  const requested = process.env.IG_GRAPH_HOST?.trim() ?? ""
  if (requested === "") {
    return { ok: true, config: { userId, accessToken, host: "graph.facebook.com" } }
  }
  if (requested !== "graph.facebook.com" && requested !== "graph.instagram.com") {
    return {
      ok: false,
      error: "invalid_env",
      detail: "IG_GRAPH_HOST must be graph.facebook.com or graph.instagram.com.",
    }
  }
  return { ok: true, config: { userId, accessToken, host: requested } }
}

const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload"

export function readYoutubeConfig(): { ok: true; config: YoutubeConfig } | EnvFailure {
  const json = process.env.YOUTUBE_OAUTH_TOKEN_JSON?.trim() ?? ""
  if (json) return readYoutubeJson(json)
  const missing: string[] = []
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim() ?? ""
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim() ?? ""
  const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim() ?? ""
  if (!clientId) missing.push("YOUTUBE_CLIENT_ID")
  if (!clientSecret) missing.push("YOUTUBE_CLIENT_SECRET")
  if (!refreshToken) missing.push("YOUTUBE_REFRESH_TOKEN")
  if (missing.length > 0) {
    return {
      ok: false,
      error: "missing_env",
      missing: ["YOUTUBE_OAUTH_TOKEN_JSON"],
      detail: "Set YOUTUBE_OAUTH_TOKEN_JSON, or YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REFRESH_TOKEN. The token needs the youtube.upload scope. Do not paste it into chat.",
    }
  }
  return { ok: true, config: { clientId, clientSecret, refreshToken } }
}

function readYoutubeJson(raw: string): { ok: true; config: YoutubeConfig } | EnvFailure {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw) as unknown
  } catch {
    return { ok: false, error: "invalid_env", detail: "YOUTUBE_OAUTH_TOKEN_JSON is not JSON." }
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "invalid_env", detail: "YOUTUBE_OAUTH_TOKEN_JSON must be an object." }
  }
  const row = parsed as Record<string, unknown>
  const clientId = typeof row.client_id === "string" ? row.client_id.trim() : ""
  const clientSecret = typeof row.client_secret === "string" ? row.client_secret.trim() : ""
  const refreshToken = typeof row.refresh_token === "string" ? row.refresh_token.trim() : ""
  const scopes = Array.isArray(row.scopes) ? row.scopes.filter((scope): scope is string => typeof scope === "string") : []
  if (scopes.length > 0 && !scopes.includes(YOUTUBE_UPLOAD_SCOPE)) {
    return {
      ok: false,
      error: "invalid_env",
      detail: "YOUTUBE_OAUTH_TOKEN_JSON is missing the youtube.upload scope.",
    }
  }
  if (!clientId || !clientSecret || !refreshToken) {
    return {
      ok: false,
      error: "invalid_env",
      detail: "YOUTUBE_OAUTH_TOKEN_JSON needs client_id, client_secret, and refresh_token.",
    }
  }
  return { ok: true, config: { clientId, clientSecret, refreshToken } }
}

export function redact(detail: string, secrets: string[]): string {
  let out = detail
  for (const secret of secrets) {
    if (secret.length > 0) out = out.split(secret).join("[redacted]")
  }
  return out.slice(0, 300)
}
