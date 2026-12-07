import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import App from './App.jsx'
import { ToastProvider } from './components/ui/Toast'
import { ConfirmProvider } from './components/ui/ConfirmDialog'
import { queryClient } from './lib/queryClient'
import { mark } from './lib/perfMarks'
import { prefetchPlayers } from './features/players/usePlayers'
import { prefetchTournaments } from './features/events/useTournaments'
import { hasStoredSession } from './lib/storedSession'
import { guestHomeGoesToSite, SITE_HOME } from './lib/guestHome'
import { installChunkReload } from './lib/chunkReload'
import { clearRetiredStorage } from './lib/retiredStorage'
import './index.css'

mark('boot')
installChunkReload()
clearRetiredStorage({ storage: window.localStorage })

// Issue the two requests that gate the most visible home-screen content (the
// greeting name and the next-event card) before React mounts, so they overlap
// with rendering instead of queueing behind it. Members only: signed-out
// visitors can't read these tables.
const signedIn = hasStoredSession()
if (signedIn) {
  prefetchPlayers(queryClient)
  prefetchTournaments(queryClient)
}

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element not found')
}

// A guest on `/home` belongs on the site (docs/public-site DESIGN). Leaving
// before React mounts skips the app's first paint; VerificationGate does the
// same for a session that turns out stale and for navigation inside the app.
if (!signedIn && guestHomeGoesToSite(window.location)) window.location.replace(SITE_HOME)
else mount(rootElement)

function mount(root: HTMLElement) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <ConfirmProvider>
            <App />
            {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}
          </ConfirmProvider>
        </ToastProvider>
      </QueryClientProvider>
    </React.StrictMode>,
  )
}
