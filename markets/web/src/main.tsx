import './polyfills'
import './styles.css'

// Solana libs read Buffer at import time, so the app loads after the polyfill.
import('./App').then(({ mount }) => mount(document.getElementById('root')!))
