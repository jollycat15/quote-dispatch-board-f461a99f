// Colours, shadows and the type scale come from src/theme/tokens.json, the same file the Naive theme reads
// (src/theme/ghl-theme.js). The :root variables below are what `text-gray-500`, `bg-primary-50`, `var(--gray-900)` and the
// rules in src/components/app/base.css resolve to. preflight:false keeps Tailwind's reset from fighting component styles.
const tokens = require('./src/theme/tokens.json')

const colors = {}
const cssVars = {
  '--base-white': tokens.base.white,
  '--base-black': tokens.base.black,
  '--base-black-rgba-opacity': tokens.overlay,
  '--app-backdrop-color': tokens.backdrop
}
for (const [palette, steps] of Object.entries(tokens.palettes)) {
  colors[palette] = {}
  for (const [step, hex] of Object.entries(steps)) {
    colors[palette][step] = `var(--${palette}-${step})`
    cssVars[`--${palette}-${step}`] = hex
  }
}
for (const [name, value] of Object.entries(tokens.shadows)) cssVars[name === 'focus' ? '--shadow' : `--shadow-${name}`] = value
const fontStack = tokens.fontFamily.map((name) => (/\s/.test(name) ? `"${name}"` : name))
cssVars['--app-font-family-base'] = fontStack.join(', ')
for (const [key, [size, lineHeight]] of Object.entries(tokens.fontSizes)) {
  cssVars[`--app-font-size-${key}`] = size
  cssVars[`--app-line-height-${key}`] = lineHeight
}
for (const [key, weight] of Object.entries(tokens.fontWeights)) cssVars[`--app-font-weight-${key}`] = weight

// Tailwind's text-xs..text-4xl are the same sizes as <AppText size="xs..4xl"> (so text-sm is 12px, not 14px).
const fontSize = { base: tokens.fontSizes.md }
for (const [key, [size, lineHeight]] of Object.entries(tokens.fontSizes)) fontSize[key] = [size, lineHeight]

module.exports = {
  content: ['./index.html', './src/**/*.{vue,js,ts}'],
  theme: { extend: { colors, fontSize, fontFamily: { sans: fontStack } } },
  corePlugins: { preflight: false },
  plugins: [({ addBase }) => addBase({ ':root': cssVars })]
}
