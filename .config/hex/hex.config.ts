import { defineHexConfig } from '@hex/commands'

const SOUND = "(?:u+m+|u+h+|e+h+m+|u+h+m+|h+m+|m{3,}h*|m{2,}h+)(?![\\p{L}\\p{N}'’-])[,.…]*"

const HESITATION = new RegExp(
  `(^|[^\\p{L}\\p{N}'’-])(${SOUND}(?:\\s+${SOUND})*)(\\s*)(\\p{L}?)`,
  'giu'
)

const RESPELLINGS: [RegExp, string][] = [
  [/(?<!\p{L})(perch|poich|affinch|bench|finch|purch|giacch|cosicch)è(?!\p{L})/giu, '$1é'],
  [/(?<!\p{L})([ns])è(?!\p{L})/giu, '$1é'],
  [/(?<!\p{L})(p)ò(?!\p{L})/giu, "$1o'"],
  [/(?<!\p{L})(qual)['’](è|era)(?!\p{L})/giu, '$1 $2'],
  [/(?<!\p{L})(un)['’](altro)(?!\p{L})/giu, '$1 $2'],
]

const tidySpeech = (text: string) => {
  const spoken = text
    .replace(
      HESITATION,
      (_, before, word, space, next) =>
        before + space + (/^\p{Lu}/u.test(word) ? next.toUpperCase() : next)
    )
    .replace(/ {2,}/g, ' ')
    .replace(/ +([,.;:?!])/g, '$1')
    .trim()
  return RESPELLINGS.reduce((result, [pattern, value]) => result.replace(pattern, value), spoken)
}

export default defineHexConfig({
  transformations: {
    'tidy-speech': {
      name: 'Tidy speech',
      description: 'Remove English and Italian HESITATIONs and fix Italian accents',
      transform: tidySpeech,
    },
  },
})
