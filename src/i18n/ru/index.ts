import type { Gender, Locale } from '../locale'
import { content, names } from './content'
import { phrases } from './phrases'
import { strings } from './strings'

const SIDE: Record<'left' | 'right', Record<Gender, string>> = {
  left: { m: 'левый', f: 'левая', n: 'левое', p: 'левые' },
  right: { m: 'правый', f: 'правая', n: 'правое', p: 'правые' },
}

const ru: Locale = { strings, phrases, names, content, sided: (name, gender, side) => `${SIDE[side][gender]} ${name}` }
export default ru
