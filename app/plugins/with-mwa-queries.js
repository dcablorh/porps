// Declares the Mobile Wallet Adapter association scheme under <queries> so Android 11+ package
// visibility lets the app see installed MWA wallets (e.g. Linking.canOpenURL('solana-wallet:/')).
// Launching the association intent works without it; this only makes wallet detection reliable.
const { withAndroidManifest } = require('expo/config-plugins')

module.exports = function withMwaQueries(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest
    manifest.queries = manifest.queries ?? [{}]
    const q = manifest.queries[0]
    q.intent = q.intent ?? []
    const has = q.intent.some((i) => (i.data ?? []).some((d) => d.$?.['android:scheme'] === 'solana-wallet'))
    if (!has) {
      q.intent.push({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        category: [{ $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
        data: [{ $: { 'android:scheme': 'solana-wallet' } }],
      })
    }
    return cfg
  })
}
