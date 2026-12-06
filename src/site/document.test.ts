import { describe, expect, it } from 'vitest'
import { renderDocument } from './document'

const render = (head: Parameters<typeof renderDocument>[0]['head']) =>
  renderDocument({ head, body: '<main>Hi</main>', stylesheets: ['/assets/app.css'] })

describe('renderDocument', () => {
  it('gives a page its title, description and canonical URL', () => {
    const html = render({
      title: 'How it works',
      description: 'Levels & formats',
      path: '/how-it-works',
    })
    expect(html).toContain('<title>How it works · Padel Lobsters</title>')
    expect(html).toContain('<meta name="description" content="Levels &#38; formats" />')
    expect(html).toContain('<link rel="canonical" href="https://padelobsters.nl/how-it-works" />')
    expect(html).toContain('<link rel="stylesheet" href="/assets/app.css" />')
  })

  it('uses the site name alone when a page has no title', () => {
    expect(render({ description: 'd', path: '/' })).toContain('<title>Padel Lobsters</title>')
  })

  it('runs the early script before the stylesheet', () => {
    const html = render({ description: 'd', path: '/', earlyScript: 'go()' })
    expect(html.indexOf('<script>go()</script>')).toBeLessThan(html.indexOf('rel="stylesheet"'))
  })

  it('keeps structured data from closing its script tag', () => {
    const html = render({ description: 'd', path: '/', jsonLd: { name: '</script><b>' } })
    expect(html).toContain('"name":"\\u003c/script>\\u003cb>"')
  })

  it("doesn't load the app bundle", () => {
    expect(render({ description: 'd', path: '/' })).not.toMatch(/type="module"/)
  })
})
