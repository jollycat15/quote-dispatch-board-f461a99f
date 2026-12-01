<script setup>
// <AppText size="lg" weight="semibold" class="text-gray-900">Label</AppText>: the CRM type scale (font size + line height
// together, and a weight). Use it for text that has a size in the design: titles, labels, hints. `size` is
// 4xs 3xs 2xs xs sm md lg xl 2xl 3xl 4xl; with type="display" it is xs sm md lg (24 / 30 / 36 / 48 px).
// Its size is an inline style, so it wins over any Tailwind text-* class on the same element (use `size`, not text-xs).
// Default md (13 / 18 px), regular, a <p> with no margin. Colour comes from a Tailwind class you pass (text-gray-500, ...).
import { computed } from 'vue'
import tokens from '../../theme/tokens.json'

const props = defineProps({
  size: { type: String, default: 'md', validator: (v) => v in tokens.fontSizes || `display-${v}` in tokens.fontSizes },
  weight: { type: String, default: 'regular', validator: (v) => v in tokens.fontWeights },
  type: { type: String, default: 'text', validator: (v) => ['text', 'display'].includes(v) },
  htmlTag: { type: String, default: 'p' },
  disabled: { type: Boolean, default: false }
})

const style = computed(() => {
  const key = props.type === 'display' && !props.size.startsWith('display-') ? `display-${props.size}` : props.size
  const [fontSize, lineHeight] = tokens.fontSizes[key] || tokens.fontSizes.md
  return {
    fontSize,
    lineHeight,
    fontWeight: tokens.fontWeights[props.weight] || tokens.fontWeights.regular,
    margin: 0,
    ...(props.disabled ? { color: 'var(--gray-300)' } : {})
  }
})
</script>

<template>
  <component :is="htmlTag" :style="style"><slot /></component>
</template>
