import type { Gender, Locale } from '../locale'
import { content } from './content'
import namesJson from './names.json'
import { phrases } from './phrases'
import { strings } from './strings'

/** Karakalpak in its Latin alphabet of 2016. Its nouns have no gender; the field is only there for languages that do. */
const names = Object.fromEntries(Object.entries(namesJson).map(([id, name]) => [id, [name, 'n'] as [string, Gender]]))

const kaa: Locale = {
  strings,
  phrases,
  names,
  content,
  uzbekRest: true,
  sided: (name, _gender, side) => `${side === 'left' ? 'shep' : 'oń'} ${name}`,
  // Its capitals: ı → Í, i → I.
  lower: (s) => s.toLowerCase().replace(/í/g, 'ı'),
}
export default kaa
