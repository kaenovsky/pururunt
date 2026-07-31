import 'server-only'
import OpenAI from 'openai'

export interface DuplicateCandidate {
  id: number
  title: string
}

export interface DuplicateCheckItem {
  key: string
  title: string
  candidates: DuplicateCandidate[]
}

const SCHEMA = {
  type: 'object',
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string', description: 'El "key" de la película scrapeada, tal cual se pasó en la entrada' },
          matchedId: {
            type: 'string',
            description:
              'El id numérico (como string) del candidato que es la MISMA película real, o el string "none" si ' +
              'ninguno de los candidatos es la misma película.',
          },
        },
        required: ['key', 'matchedId'],
        additionalProperties: false,
      },
    },
  },
  required: ['results'],
  additionalProperties: false,
} as const

interface RawResult {
  key: string
  matchedId: string
}

// Last-resort tie-breaker for movies that made it through as "new" (no tmdbId match, no
// close-enough title match) but still have a few textually-similar candidates worth a
// second opinion — e.g. "PADRE MADRE HERMANA HERMANO" vs. the DB's "PADRE, MADRE, HERMANA,
// HERMANO", or a reordered/abbreviated title that punctuation-stripping alone won't catch.
// Batches every ambiguous movie from a single scrape run into one call instead of one
// call per movie, since this can run for any of the 3 scrapers (cosmos/lorca/cacodelphia)
// and most runs won't need it at all.
export async function findLLMDuplicates(items: DuplicateCheckItem[]): Promise<Record<string, number | null>> {
  const apiKey = process.env.OPENAI_API_KEY
  const withCandidates = items.filter((i) => i.candidates.length > 0)
  if (!apiKey || withCandidates.length === 0) return {}

  const client = new OpenAI({ apiKey })

  try {
    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_DUPLICATE_CHECK_MODEL || 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'Sos un validador que decide si una película recién scrapeada de una cartelera de cine ya está cargada ' +
            'en la base de datos, bajo un título con formato distinto (comas, orden de palabras, mayúsculas, ' +
            'abreviaturas, traducción). Te paso una lista de películas nuevas, cada una con hasta 3 candidatos ya ' +
            'existentes en la base con título parecido. Para cada película, decidí si alguno de sus candidatos es ' +
            'realmente la MISMA película (no una secuela, ni una película distinta con nombre parecido) y devolvé ' +
            'su id como string. Si no estás razonablemente seguro de que sea la misma película, devolvé "none" — ' +
            'ante la duda, preferí "none" antes que fusionar películas distintas.',
        },
        { role: 'user', content: JSON.stringify(withCandidates, null, 2) },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'duplicate_check', strict: true, schema: SCHEMA },
      },
    })

    const raw = completion.choices[0]?.message?.content
    if (!raw) return {}

    const parsed = JSON.parse(raw) as { results: RawResult[] }
    const map: Record<string, number | null> = {}
    for (const r of parsed.results) {
      map[r.key] = r.matchedId === 'none' ? null : parseInt(r.matchedId, 10) || null
    }
    return map
  } catch {
    return {}
  }
}
