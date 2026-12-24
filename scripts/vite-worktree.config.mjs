import { mergeConfig } from 'vite'
import base from '../vite.config.ts'
export default mergeConfig(base, { server: { fs: { allow: ['/Users/apple/Documents/Loyihalar/neuro-atlas-sx/node_modules', '/Users/apple/Documents/Loyihalar/neuro-atlas'] } } })
