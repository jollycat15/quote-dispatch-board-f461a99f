<script setup>
// <AppIcon name="users" /> renders an outline icon from icons.js at 16px, coloured by the surrounding text class.
// Icon-only button: <NButton aria-label="Edit"><template #icon><AppIcon name="edit" /></template></NButton> (a default, secondary
// button; always an aria-label, there is no visible text; base.css makes it square). size: 14 | 16 (default, buttons/toolbars/tags) | 20 (cards, stat chips) | 24.
import { computed } from 'vue'
import { NIcon } from 'naive-ui'
import { iconComponent } from './icons.js'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 16 }
})
const Glyph = computed(() => iconComponent(props.name))
</script>

<template>
  <NIcon :size="size" class="shrink-0">
    <component :is="Glyph" />
  </NIcon>
</template>
