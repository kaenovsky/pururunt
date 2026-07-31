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
          note: {
            type: 'string',
            description:
              'Explicación breve (1 frase) de qué revisaste y si corregiste algo, ej: ' +
              '"Sin cambios, los datos ya estaban bien" o "Corregí el título: tenía la clasificación pegada al final".',
          },
        },
        required: ['title', 'rating', 'synopsis', 'note'],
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
  note: string
}

export interface ValidationResult {
  movies: ScrapedMovie[]
  // Per-movie explanation of what the LLM checked/changed, keyed by the movie's (regex-parsed)
  // title. gpt-4o-mini doesn't expose real reasoning/thinking tokens, so this is a deliberate
  // stand-in: we ask the model to report its own corrections instead of true chain-of-thought.
  notes: Record<string, string>
}

// Safety net that runs after the regex parser: cross-checks each parsed movie's title,
// rating and synopsis against the raw newsletter HTML and fixes anything the regex got
// wrong (stray rating text stuck to a title, garbled accents, truncated sentences).
// Screenings/dates are left untouched — the regex extracts those far more reliably than
// an LLM would, so this only ever touches the three text fields.
export async function validateWithLLM(movies: ScrapedMovie[], rawHtml: string): Promise<ValidationResult> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey || movies.length === 0) return { movies, notes: {} }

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
            'Devolvé exactamente la misma cantidad de películas, en el mismo orden que la entrada, con una nota breve por ' +
            'película explicando qué revisaste.',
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
    if (!raw) return { movies, notes: {} }

    const parsed = JSON.parse(raw) as { movies: ValidatedMovie[] }
    if (parsed.movies.length !== movies.length) return { movies, notes: {} }

    const notes: Record<string, string> = {}
    const validated = movies.map((m, i) => {
      const v = parsed.movies[i]
      const title = v?.title?.trim().toUpperCase() || m.title
      if (v?.note) notes[title] = v.note
      return {
        ...m,
        title,
        rating: v?.rating?.trim() || m.rating,
        synopsis: v?.synopsis?.trim() || m.synopsis,
      }
    })

    return { movies: validated, notes }
  } catch {
    // If the LLM call fails for any reason, fall back to the regex-only result rather
    // than blocking the import.
    return { movies, notes: {} }
  }
}
