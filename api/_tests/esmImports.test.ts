import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Vercel runs api/ as native ESM ("type": "module"), so every relative import
// it reaches, into src/ too, must name its file. Vitest resolves imports
// without an extension, so the other api tests can't catch a missing one.
// `import type` is left out: the compiler drops it, so it never loads a file.
//
// None of them may be a `.tsx` file: Vercel's file tracer finds `x.ts` behind
// `./x.js` but never `x.tsx`, so the file isn't deployed and the function
// fails to load (every event page was a 500). Components reach a function as
// a bundle instead (scripts/build-function-pages.mjs).

const API = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// `import … from './x.js'`, `export … from`, `import './x.js'` and `import('./x.js')`.
const RELATIVE_IMPORT =
  /(?:(?:import|export)(?!\s+type\s)[^'"]*?from\s+|import\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g

const entries = () =>
  readdirSync(API)
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(API, f))

// `./x.js` is the compiled name of `./x.ts` or `./x.tsx`.
const sourceFor = ({ from, spec }: { from: string; spec: string }) => {
  const base = resolve(dirname(from), spec).replace(/\.js$/, '')
  return ['.ts', '.tsx'].map((ext) => base + ext).find(existsSync)
}

const fromRoot = (file: string) => relative(join(API, '..'), file)

function reachedImports(): { unnamed: string[]; tsx: string[] } {
  const seen = new Set<string>()
  const unnamed: string[] = []
  const tsx: string[] = []
  const visit = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(RELATIVE_IMPORT)) {
      if (!/\.(js|json)$/.test(spec)) unnamed.push(`${fromRoot(file)}: ${spec}`)
      const next = sourceFor({ from: file, spec })
      if (next?.endsWith('.tsx')) tsx.push(`${fromRoot(file)}: ${spec}`)
      if (next) visit(next)
    }
  }
  entries().forEach(visit)
  return { unnamed, tsx }
}

describe('api functions as native ESM', () => {
  it('reach only relative imports that name their file', () => {
    expect(reachedImports().unnamed).toEqual([])
  })

  it('reach no .tsx file', () => {
    expect(reachedImports().tsx).toEqual([])
  })
})
