import { SESSION_KEY } from '../lib/storedSession.js'

// Sign-in links that fall back to the site root carry their tokens in the URL.
const AUTH_PARAMS = /(^|[#&?])(access_token=|token_hash=|error_description=|code=[0-9a-f]{8}-)/

/**
 * Inline script for `/`: members, and sign-in links that landed here, go on to
 * the app before anything is drawn (DECISIONS D-5).
 */
export const memberRedirectScript = (): string =>
  `(function(){var l=location,go=${AUTH_PARAMS}.test(l.search+l.hash);` +
  `if(!go){try{var k=${SESSION_KEY};for(var i=0;i<localStorage.length;i++)` +
  `if(k.test(localStorage.key(i)||'')){go=true;break}}catch(e){}}` +
  `if(go){window.__toApp=true;l.replace('/home'+l.search+l.hash)}})()`

/**
 * Inline script for server pages the app mounts over (event pages): a saved
 * session marks `<html>` as `member`, and `MEMBER_STYLE` hides what the server
 * drew, so a member never sees the guest card before the app draws their view
 * (CONTRACTS C-7).
 */
export const memberClassScript = (): string =>
  `(function(){try{var k=${SESSION_KEY};for(var i=0;i<localStorage.length;i++)` +
  `if(k.test(localStorage.key(i)||'')){document.documentElement.className+=' member';break}}catch(e){}})()`

export const SERVER_CONTENT_ID = 'site-ssr'
export const MEMBER_STYLE = `html.member #${SERVER_CONTENT_ID}{display:none}`

/**
 * Vercel Web Analytics without the app bundle. Query strings and hashes are dropped
 * (G5b), and a member on their way to the app isn't counted as a visitor.
 */
export const analyticsScript = (): string =>
  `window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};` +
  `va('beforeSend',function(e){if(window.__toApp)return null;var u=new URL(e.url);return Object.assign({},e,{url:u.origin+u.pathname})})`

export const ANALYTICS_SRC = '/_vercel/insights/script.js'

/**
 * Opens the WhatsApp group from a site page, the way `openGroupLink` does in the
 * app: the link is fetched on tap, never shipped in the page (#150), and the tab
 * opens inside the tap so popup blockers allow it. Without JavaScript, or when
 * the fetch fails, the link's own `href` (the app) is the fallback.
 */
export const groupLinkScript = ({
  supabaseUrl,
  anonKey,
}: {
  supabaseUrl: string
  anonKey: string
}): string =>
  `document.addEventListener('click',function(e){` +
  `var a=e.target.closest&&e.target.closest('[data-group-link]');if(!a)return;e.preventDefault();` +
  `var t=window.open('','_blank');` +
  `fetch(${JSON.stringify(`${supabaseUrl}/rest/v1/rpc/get_group_link`)},{method:'POST',` +
  `headers:{apikey:${JSON.stringify(anonKey)},Authorization:${JSON.stringify(`Bearer ${anonKey}`)},'Content-Type':'application/json'},body:'{}'})` +
  `.then(function(r){return r.ok?r.json():null}).then(function(link){` +
  `if(typeof link!=='string'||link.indexOf('https://')!==0)throw 0;` +
  `if(!t){location.assign(link);return}t.opener=null;t.location.href=link})` +
  `.catch(function(){if(t)t.close();location.assign(a.href)})})`

export const NEXT_EVENT_ID = 'next-event'
export const NEXT_EVENT_URL = '/api/site?page=next-event'

/**
 * Fills Home's next event from `api/site` (DECISIONS D-15). Home is built at
 * deploy time, so it can't hold a live event itself. With no upcoming event,
 * or a failed fetch, the block stays hidden.
 */
export const nextEventScript = (): string =>
  `(function(){var el=document.getElementById(${JSON.stringify(NEXT_EVENT_ID)});if(!el||!window.fetch)return;` +
  `fetch(${JSON.stringify(NEXT_EVENT_URL)}).then(function(r){return r.ok?r.text():''})` +
  `.then(function(html){if(html){el.innerHTML=html;el.hidden=false}}).catch(function(){})})()`
