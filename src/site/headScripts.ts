import { SESSION_KEY } from '../lib/storedSession.js'

// Sign-in links that fall back to the site root carry their tokens in the URL.
const AUTH_PARAMS = /(^|[#&?])(access_token|code|token_hash|error_description)=/

/**
 * Inline script for `/`: members, and sign-in links that landed here, go on to
 * the app before anything is drawn (DECISIONS D-5).
 */
export const memberRedirectScript = (): string =>
  `(function(){var l=location,go=${AUTH_PARAMS}.test(l.search+l.hash);` +
  `if(!go){try{var k=${SESSION_KEY};for(var i=0;i<localStorage.length;i++)` +
  `if(k.test(localStorage.key(i)||'')){go=true;break}}catch(e){}}` +
  `if(go)l.replace('/home'+l.search+l.hash)})()`

/** Vercel Web Analytics without the app bundle. Query strings and hashes are dropped (G5b). */
export const analyticsScript = (): string =>
  `window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};` +
  `va('beforeSend',function(e){var u=new URL(e.url);return Object.assign({},e,{url:u.origin+u.pathname})})`

export const ANALYTICS_SRC = '/_vercel/insights/script.js'
