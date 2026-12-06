// Shared (client + server). Countries are stored as ISO 3166-1 alpha-2 codes
// ("AR", "FR"; comma-separated for co-productions) and shown in Spanish.

const ALPHA2 = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ')
// Historical codes TMDB still uses for old films.
const HISTORICAL: Record<string, string> = { SU: 'Unión Soviética', XC: 'Checoslovaquia', YU: 'Yugoslavia', XG: 'Alemania del Este', DD: 'Alemania del Este' }

const es = new Intl.DisplayNames(['es'], { type: 'region' })
const en = new Intl.DisplayNames(['en'], { type: 'region' })

const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

let byName: Map<string, string> | null = null
function nameIndex() {
  if (byName) return byName
  byName = new Map()
  for (const code of ALPHA2) {
    for (const dn of [es, en]) {
      const name = dn.of(code)
      if (name && name !== code) byName.set(strip(name), code)
    }
  }
  for (const [code, name] of Object.entries(HISTORICAL)) byName.set(strip(name), code)
  // Common variants seen in scraped data
  const extra: Record<string, string> = {
    'eeuu': 'US', 'ee.uu.': 'US', 'ee. uu.': 'US', 'usa': 'US', 'estados unidos de america': 'US',
    'reino unido de gran bretana': 'GB', 'inglaterra': 'GB', 'corea': 'KR', 'corea del sur': 'KR',
    'iran': 'IR', 'rusia': 'RU', 'holanda': 'NL', 'paises bajos': 'NL', 'republica checa': 'CZ', 'chequia': 'CZ',
  }
  for (const [n, c] of Object.entries(extra)) byName.set(n, c)
  return byName
}

/** One raw country ("Argentina", "ar", "Irán") → "AR". null when unrecognizable ("123"). */
export function toCountryCode(raw: string): string | null {
  const s = raw.trim()
  if (!s) return null
  if (/^[A-Za-z]{2}$/.test(s)) {
    const up = s.toUpperCase()
    return ALPHA2.includes(up) || up in HISTORICAL ? up : null
  }
  return nameIndex().get(strip(s)) ?? null
}

/** "Argentina, Francia" / "AR,FR" → "AR, FR" (unrecognized parts are kept as written). */
export function normalizeCountries(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null
  const parts = raw.split(/[,/]/).map((p) => p.trim()).filter(Boolean)
  const out = parts.map((p) => toCountryCode(p) ?? (/^\d+$/.test(p) ? null : p)).filter((p): p is string => !!p)
  return out.length ? [...new Set(out)].join(', ') : null
}

/** For display: "AR, FR" → "Argentina, Francia". Leaves non-code text as is. */
export function formatCountry(raw: string | null | undefined): string {
  if (!raw?.trim()) return ''
  return raw
    .split(',')
    .map((p) => {
      const t = p.trim()
      if (HISTORICAL[t]) return HISTORICAL[t]
      if (/^[A-Z]{2}$/.test(t) && ALPHA2.includes(t)) return es.of(t) ?? t
      return t
    })
    .filter(Boolean)
    .join(', ')
}
