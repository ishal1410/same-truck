// Puts the current scene.svg into the first screen (draft tool).
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const D = join(import.meta.dirname, '../')
const page = readFileSync(D + 'first-screen.html', 'utf8')
const svg = readFileSync(D + 'scene.svg', 'utf8').trim()
writeFileSync(D + 'first-screen.html', page.replace(/<!-- scene -->[\s\S]*?<!-- \/scene -->/, () => `<!-- scene -->\n${svg}\n<!-- /scene -->`))
