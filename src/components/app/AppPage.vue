<script setup>
// Page shell for every screen: gray-50 canvas, 16px gutter, 20px title + 12px subtitle, actions top-right.
// width="full" (default) for everything with cards, tables, filters, tabs or several sections; width="form" (768px)
// only for a page that is ONE single-column form.
// Put exactly ONE primary button in #actions (<NButton type="primary">); others are plain <NButton>s (gray).
import { NButton } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import AppText from './AppText.vue'

defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  /** Label of the page the back arrow returns to ("Jobs"). Shows an arrow left of the title; emits back. */
  back: { type: String, default: '' },
  width: { type: String, default: 'full', validator: (v) => ['full', 'form'].includes(v) }
})
const emit = defineEmits(['back'])
</script>

<template>
  <div class="app-page bg-gray-50 p-4">
    <div class="flex flex-col gap-4" :class="width === 'form' ? 'max-w-3xl' : ''">
      <header class="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div class="flex min-w-0 items-start gap-1">
          <NButton
            v-if="back"
            id="app-page-back"
            text
            class="-ml-2 !p-2"
            :aria-label="`Back to ${back}`"
            @click="emit('back')"
          >
            <template #icon><AppIcon name="arrow-left" :size="20" /></template>
          </NButton>
          <div class="flex min-w-0 flex-col gap-1">
            <div class="flex flex-wrap items-center gap-2">
              <AppText size="4xl" weight="bold" html-tag="h1" class="text-gray-900">{{ title }}</AppText>
              <slot name="title-extra" />
            </div>
            <AppText v-if="subtitle" size="sm" class="text-gray-500">{{ subtitle }}</AppText>
          </div>
        </div>
        <div v-if="$slots.actions" class="flex shrink-0 flex-wrap items-center gap-2">
          <slot name="actions" />
        </div>
      </header>
      <slot />
    </div>
  </div>
</template>
