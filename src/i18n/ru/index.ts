import type { Gender, Locale } from '../locale'
import { content, names } from './content'
import { phrases } from './phrases'
import { quiz } from './quiz'
import { strings } from './strings'

const SIDE: Record<'left' | 'right', Record<Gender, string>> = {
  left: { m: 'левый', f: 'левая', n: 'левое', p: 'левые' },
  right: { m: 'правый', f: 'правая', n: 'правое', p: 'правые' },
}

// A name with no Russian source stays in Latin, where a Russian adjective cannot agree with it.
const ru: Locale = {
  strings,
  phrases,
  names,
  content,
  quiz,
  sided: (name, gender, side) => (/^[a-z]/.test(name) ? `${name} (${side === 'left' ? 'слева' : 'справа'})` : `${SIDE[side][gender]} ${name}`),
}
export default ru
