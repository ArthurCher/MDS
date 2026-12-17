export const DAILY_CAP = 5
export const MAX_VIDEO_BYTES = 128 * 1024 * 1024
export const GRAPH_VERSION = "v27.0"
export const EVAL_REEL_ID = "ig_eval_reel_1"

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
  const missing: string[] = []
  const userId = process.env.IG_USER_ID?.trim() ?? ""
  const accessToken = process.env.IG_ACCESS_TOKEN?.trim() ?? ""
  if (!userId) missing.push("IG_USER_ID")
  if (!accessToken) missing.push("IG_ACCESS_TOKEN")
  if (missing.length > 0) {
    return {
      ok: false,
      error: "missing_env",
      missing,
      detail: "Set the named variables on the agent. Do not paste tokens into chat.",
    }
  }
  if (!/^[0-9]{5,32}$/.test(userId)) {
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

export function readYoutubeConfig(): { ok: true; config: YoutubeConfig } | EnvFailure {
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
      missing,
      detail: "Set the named variables on the agent. Do not paste tokens into chat.",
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
