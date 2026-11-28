// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    // React Three Fiber elements take three.js props (position, args, rotation...) that the DOM-oriented rule doesn't know.
    files: ['src/**/*-3d.tsx'],
    rules: { 'react/no-unknown-property': 'off' },
  },
  {
    ignores: ['anchor/src/client/js/generated/*', 'anchor/target/*', 'dist/*'],
  },
])
