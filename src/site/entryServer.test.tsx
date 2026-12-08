import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { APP_SIGN_IN } from '../lib/guestHome'
import { ABOUT, ABOUT_READY } from './copy'
import { renderStaticPages } from './entryServer'

const pages = renderStaticPages({ stylesheets: ['/assets/app.css'] })
const page = (file: string) => pages.find((p) => p.file === file)?.html ?? ''

describe('renderStaticPages', () => {
  it('builds Home, how it works and the FAQ, each with its own canonical URL', () => {
    expect(page('index.html')).toContain('<link rel="canonical" href="https://padelobsters.nl/" />')
    expect(page('how-it-works/index.html')).toContain(
      '<link rel="canonical" href="https://padelobsters.nl/how-it-works" />',
    )
    expect(page('faq/index.html')).toContain(
      '<link rel="canonical" href="https://padelobsters.nl/faq" />',
    )
  })

  it('gives each page one h1 and its text without scripts', () => {
    for (const { html } of pages) expect(html.match(/<h1/g)).toHaveLength(1)
    expect(page('how-it-works/index.html')).toContain('Playtomic')
    expect(page('faq/index.html')).toContain('mailto:hello@padelobsters.nl')
  })

  it('puts Organization data on Home only (C-8)', () => {
    expect(page('index.html')).toContain('"@type":"Organization"')
    expect(page('faq/index.html')).not.toContain('application/ld+json')
  })

  it('sends members on from Home only', () => {
    expect(page('index.html')).toContain("replace('/home'")
    expect(page('how-it-works/index.html')).not.toContain("replace('/home'")
  })

  it('loads the photo wall and the next event on Home only, under the intro (D-15)', () => {
    const home = page('index.html')
    expect(home).toContain(
      '</section><div data-block="/api/site?page=photo-wall" hidden=""></div>' +
        '<div data-block="/api/site?page=next-event" hidden=""></div><section',
    )
    expect(home).toContain('querySelectorAll("[data-block]")')
    expect(home).not.toContain('<img data-photo')
    expect(page('faq/index.html')).not.toContain('data-block')
  })

  it('builds and links About us only once its text is in (D-6a)', () => {
    expect(pages.some((p) => p.file === 'about/index.html')).toBe(ABOUT_READY)
    expect(page('index.html').includes('href="/about"')).toBe(ABOUT_READY)
  })

  it('links only to pages it builds, the calendar, or the app', () => {
    const built = new Set(pages.map((p) => `/${p.file.replace(/\/?index\.html$/, '')}`))
    // `/calendar` is drawn by `api/site`.
    const appPaths = new Set(['/calendar', APP_SIGN_IN])
    for (const { html } of pages) {
      const links = [...html.matchAll(/<a\b[^>]*\bhref="(\/[^"]*)"/g)].map(([, href]) => href)
      expect(links).toEqual(expect.arrayContaining(['/how-it-works', '/faq']))
      expect(links.filter((href) => !built.has(href) && !appPaths.has(href))).toEqual([])
    }
  })

  it('has a flag file for every organizer', () => {
    const missing = ABOUT.who.organizers.filter(
      ({ country }) => !existsSync(new URL(`../../public/flags/${country}.svg`, import.meta.url)),
    )
    expect(missing).toEqual([])
  })
})
