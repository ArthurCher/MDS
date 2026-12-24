import { randomBytes } from "node:crypto"
import { createServer } from "node:http"
import { URL } from "node:url"

const port = 53682
const redirectUri = `http://127.0.0.1:${port}/callback`
const clientId = process.env.YOUTUBE_CLIENT_ID?.trim() ?? ""
const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim() ?? ""

if (!clientId || !clientSecret) {
  console.error("Set YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET in the environment.")
  process.exit(1)
}

const state = randomBytes(16).toString("hex")
const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth")
auth.searchParams.set("client_id", clientId)
auth.searchParams.set("redirect_uri", redirectUri)
auth.searchParams.set("response_type", "code")
auth.searchParams.set("scope", "https://www.googleapis.com/auth/youtube.upload")
auth.searchParams.set("access_type", "offline")
auth.searchParams.set("prompt", "consent")
auth.searchParams.set("login_hint", process.env.YOUTUBE_LOGIN_HINT?.trim() || "artur.cheremisin@gmail.com")
auth.searchParams.set("state", state)

console.log("Open this URL, sign in as artur.cheremisin@gmail.com, and allow upload:")
console.log(auth.toString())

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", redirectUri)
  if (url.pathname !== "/callback") {
    res.writeHead(404)
    res.end()
    return
  }
  const denied = url.searchParams.get("error")
  const code = url.searchParams.get("code")
  const returnedState = url.searchParams.get("state")
  if (denied || !code || returnedState !== state) {
    res.writeHead(400, { "content-type": "text/plain; charset=utf-8" })
    res.end("Google did not return a usable code. You can close this tab.")
    console.error(denied ?? "missing or mismatched OAuth code")
    server.close()
    process.exitCode = 1
    return
  }

  void exchange(code)
    .then((refreshToken) => {
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" })
      res.end("Refresh token printed in the terminal. You can close this tab.")
      console.log("Save this entire JSON as the secret YOUTUBE_OAUTH_TOKEN_JSON. Do not send it in chat:")
      console.log(JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        scopes: ["https://www.googleapis.com/auth/youtube.upload"],
        token_uri: "https://oauth2.googleapis.com/token",
      }))
      server.close()
    })
    .catch((error) => {
      const message = error instanceof Error ? error.message : "token exchange failed"
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" })
      res.end("Token exchange failed. See the terminal.")
      console.error(message)
      server.close()
      process.exitCode = 1
    })
})

server.listen(port, "127.0.0.1")
setTimeout(() => {
  console.error("Timed out waiting for the browser redirect.")
  server.close()
  process.exit(1)
}, 5 * 60 * 1000).unref()

async function exchange(code) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  })
  const body = await res.json()
  if (!res.ok || typeof body.refresh_token !== "string" || body.refresh_token.length === 0) {
    const reason = typeof body.error_description === "string" ? body.error_description : "no refresh_token"
    throw new Error(reason)
  }
  return body.refresh_token
}
