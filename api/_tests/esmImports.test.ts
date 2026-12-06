import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Vercel runs api/ as native ESM ("type": "module"), so every relative import
// it reaches, into src/ too, must name its file. Vitest resolves imports
// without an extension, so the other api tests can't catch a missing one.
// `import type` is left out: the compiler drops it, so it never loads a file.

const API = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const RELATIVE_IMPORT = /(?:import|export)(?!\s+type\s)[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]/g

const entries = () =>
  readdirSync(API)
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(API, f))

// `./x.js` is the compiled name of `./x.ts` or `./x.tsx`.
const sourceFor = ({ from, spec }: { from: string; spec: string }) => {
  const base = resolve(dirname(from), spec).replace(/\.js$/, '')
  return ['.ts', '.tsx'].map((ext) => base + ext).find(existsSync)
}

function unnamedImports(): string[] {
  const seen = new Set<string>()
  const missing: string[] = []
  const visit = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(RELATIVE_IMPORT)) {
      if (!/\.(js|json)$/.test(spec)) missing.push(`${relative(join(API, '..'), file)}: ${spec}`)
      const next = sourceFor({ from: file, spec })
      if (next) visit(next)
    }
  }
  entries().forEach(visit)
  return missing
}

describe('api functions as native ESM', () => {
  it('reach only relative imports that name their file', () => {
    expect(unnamedImports()).toEqual([])
  })
})
