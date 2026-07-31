import 'server-only'

// Decodes a quoted-printable body: strips soft line breaks (trailing "=" before
// a newline) and turns "=XX" hex escapes into raw bytes, then reinterprets the
// byte sequence as UTF-8 (mail bodies from this sender are always UTF-8).
function decodeQuotedPrintable(text: string): string {
  const withoutSoftBreaks = text.replace(/=\r?\n/g, '')
  const bytes: number[] = []
  for (let i = 0; i < withoutSoftBreaks.length; i++) {
    const char = withoutSoftBreaks[i]
    if (char === '=' && /^[0-9A-Fa-f]{2}$/.test(withoutSoftBreaks.slice(i + 1, i + 3))) {
      bytes.push(parseInt(withoutSoftBreaks.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      bytes.push(char.charCodeAt(0))
    }
  }
  return Buffer.from(bytes).toString('utf8')
}

function extractHtmlPart(rawSource: string): string | null {
  const boundaryMatch = rawSource.match(/boundary="?([^"\r\n;]+)"?/i)
  if (!boundaryMatch) return null

  const boundary = boundaryMatch[1]
  const parts = rawSource.split(new RegExp(`--${boundary.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'))

  for (const part of parts) {
    if (!/Content-Type:\s*text\/html/i.test(part)) continue

    const isQuotedPrintable = /Content-Transfer-Encoding:\s*quoted-printable/i.test(part)
    const headerEnd = part.search(/\r?\n\r?\n/)
    const body = headerEnd === -1 ? part : part.slice(headerEnd).replace(/^\r?\n\r?\n/, '')

    return isQuotedPrintable ? decodeQuotedPrintable(body) : body
  }

  return null
}

// Accepts either raw MIME source (headers + multipart boundaries, as copied from
// Gmail's "Show original") or already-decoded HTML (the previous expected input),
// and always returns clean, decoded HTML. This lets the admin paste the raw
// source directly instead of manually cleaning it up first.
export function normalizeNewsletterInput(input: string): string {
  const looksLikeRawMime = /^(Delivered-To|Received|Return-Path|From|Content-Type):/im.test(input) && /boundary=/i.test(input)
  if (!looksLikeRawMime) return input

  const htmlPart = extractHtmlPart(input)
  if (htmlPart) return htmlPart

  // Multipart but no text/html part found (or single-part quoted-printable email) —
  // fall back to decoding the whole thing if it declares quoted-printable encoding.
  if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(input)) {
    return decodeQuotedPrintable(input)
  }

  return input
}
