import { AUTH_PARAMS } from '../lib/guestHome.js'
import { SESSION_KEY } from '../lib/storedSession.js'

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

/** Home's blocks from `api/site`, each filled into the element that names it. */
export const BLOCK_ATTR = 'data-block'
export const NEXT_EVENT_URL = '/api/site?page=next-event'
export const PHOTO_WALL_URL = '/api/site?page=photo-wall'

/** Marks a photo-wall image, so the script can take out one that fails to load. */
export const PHOTO_ATTR = 'data-photo'

/**
 * Fills Home's blocks from `api/site` (DECISIONS D-15). Home is built at
 * deploy time, so it can't hold live data itself. A block with nothing to
 * show, or a failed fetch, stays hidden. The fetches run together and the
 * blocks are filled from the top down, so one never pushes down another that
 * is already showing. A cached block can name a photo that was replaced since:
 * an image that fails to load is taken out, with whatever it leaves empty, and
 * the photos beside it lose the `sizes` that no longer fits them.
 */
export const blocksScript = (): string =>
  `(function(){if(!window.fetch)return;var shown=Promise.resolve();` +
  `[].forEach.call(document.querySelectorAll(${JSON.stringify(`[${BLOCK_ATTR}]`)}),function(el){` +
  `el.addEventListener('error',function(e){var t=e.target;` +
  `if(!t||!t.hasAttribute||!t.hasAttribute(${JSON.stringify(PHOTO_ATTR)}))return;` +
  `var p=t.parentNode;p.removeChild(t);` +
  `[].forEach.call(p.querySelectorAll('img'),function(i){i.removeAttribute('sizes')});` +
  `while(p!==el&&!p.querySelector('img')){var up=p.parentNode;up.removeChild(p);p=up}` +
  `if(!el.querySelector('img')){el.hidden=true;el.innerHTML=''}},true);` +
  `var block=fetch(el.getAttribute(${JSON.stringify(BLOCK_ATTR)})).then(function(r){return r.ok?r.text():''})` +
  `.catch(function(){return''});` +
  `shown=shown.then(function(){return block}).then(function(html){if(html){el.innerHTML=html;el.hidden=false}})})})()`
