import { INSTAGRAM_URL, SITE_IMAGE_PATH, SITE_NAME, SITE_URL } from '../../siteMeta.js'

/** `Organization` data for Home (public-site C-8). */
export const organizationJsonLd = (): object => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}${SITE_IMAGE_PATH}`,
  sameAs: [INSTAGRAM_URL],
  areaServed: { '@type': 'City', name: 'Amsterdam' },
})
