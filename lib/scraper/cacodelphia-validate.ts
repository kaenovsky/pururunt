import 'server-only'
import OpenAI from 'openai'
import type { ScrapedMovie } from './types'

const VALIDATION_SCHEMA = {
  type: 'object',
  properties: {
    movies: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Título de la película, sin texto de la clasificación pegado' },
          rating: { type: 'string', description: 'Clasificación tal cual aparece, ej: ATP, SP, R-13, R-17, G' },
          synopsis: { type: 'string', description: 'Sinopsis con acentos y caracteres correctos' },
        },
        required: ['title', 'rating', 'synopsis'],
        additionalProperties: false,
      },
    },
  },
  required: ['movies'],
  additionalProperties: false,
} as const

interface ValidatedMovie {
  title: string
  rating: string
  synopsis: string
}

// Safety net that runs after the regex parser: cross-checks each parsed movie's title,
// rating and synopsis against the raw newsletter HTML and fixes anything the regex got
// wrong (stray rating text stuck to a title, garbled accents, truncated sentences).
// Screenings/dates are left untouched — the regex extracts those far more reliably than
// an LLM would, so this only ever touches the three text fields.
export async function validateWithLLM(movies: ScrapedMovie[], rawHtml: string): Promise<ScrapedMovie[]> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey || movies.length === 0) return movies

  const client = new OpenAI({ apiKey })

  const input = movies.map((m) => ({ title: m.title, rating: m.rating, synopsis: m.synopsis }))

  try {
    const completion = await client.chat.completions.create({
      model: process.env.OPENAI_CACODELPHIA_MODEL || 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content:
            'Sos un validador de datos de una cartelera de cine argentina extraídos por regex de un newsletter HTML. ' +
            'Para cada película del array de entrada, revisá el título, la clasificación (rating) y la sinopsis contra ' +
            'el HTML crudo del newsletter que te paso, y corregí SOLO si el dato extraído por regex está mal (por ejemplo: ' +
            'el título tiene texto de la clasificación pegado al final, o la sinopsis tiene caracteres mal decodificados o ' +
            'está cortada). Si un campo ya está bien, devolvelo idéntico. No inventes información que no esté en el HTML. ' +
            'Devolvé exactamente la misma cantidad de películas, en el mismo orden que la entrada.',
        },
        {
          role: 'user',
          content: `HTML crudo del newsletter:\n\n${rawHtml}\n\nPelículas extraídas por regex (a validar/corregir):\n${JSON.stringify(input, null, 2)}`,
        },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'cacodelphia_validation', strict: true, schema: VALIDATION_SCHEMA },
      },
    })

    const raw = completion.choices[0]?.message?.content
    if (!raw) return movies

    const parsed = JSON.parse(raw) as { movies: ValidatedMovie[] }
    if (parsed.movies.length !== movies.length) return movies

    return movies.map((m, i) => ({
      ...m,
      title: parsed.movies[i]?.title?.trim().toUpperCase() || m.title,
      rating: parsed.movies[i]?.rating?.trim() || m.rating,
      synopsis: parsed.movies[i]?.synopsis?.trim() || m.synopsis,
    }))
  } catch {
    // If the LLM call fails for any reason, fall back to the regex-only result rather
    // than blocking the import.
    return movies
  }
}
