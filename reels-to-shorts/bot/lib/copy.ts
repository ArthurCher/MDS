const TITLE_MAX = 100
const DESCRIPTION_MAX = 5000

export type ShapedCopy = {
  ok: true
  title: string
  description: string
}

export type CopyFailure = {
  ok: false
  error: "title_empty" | "title_too_long"
  detail: string
}

export function shapeCopy(
  rawTitle: string,
  rawDescription: string,
  permalink: string,
  igMediaId: string,
  asShort = true,
): ShapedCopy | CopyFailure {
  const title = rawTitle.replace(/\s+/g, " ").trim()
  if (title.length === 0) {
    return { ok: false, error: "title_empty", detail: "Title is empty." }
  }
  if (title.length > TITLE_MAX) {
    return {
      ok: false,
      error: "title_too_long",
      detail: `Title is ${title.length} characters. The maximum is ${TITLE_MAX}.`,
    }
  }

  let youtubeTitle = title
  let description = rawDescription.replace(/\r\n/g, "\n").trim()
  if (asShort && !/#shorts\b/i.test(youtubeTitle)) {
    const withShorts = `${youtubeTitle} #Shorts`
    if (withShorts.length <= TITLE_MAX) youtubeTitle = withShorts
    else if (!/#shorts\b/i.test(description)) description = description ? `#Shorts\n${description}` : "#Shorts"
  }

  const marker = `ig-media:${igMediaId}`
  const footer = [permalink.trim(), marker].filter((line) => line.length > 0).join("\n")
  if (!description.includes(marker)) {
    description = description ? `${description}\n\n${footer}` : footer
  }
  if (description.length > DESCRIPTION_MAX) description = description.slice(0, DESCRIPTION_MAX)

  return { ok: true, title: youtubeTitle, description }
}
