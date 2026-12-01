<script setup>
// White card with an optional header row (16px title, 13px description, #actions on the right).
// Use one per concern; never nest sections. `flush` drops body padding (lists that run edge to edge; tables keep it, they draw their own frame).
import AppText from './AppText.vue'

defineProps({
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  flush: { type: Boolean, default: false },
  tone: { type: String, default: 'default', validator: (v) => ['default', 'danger'].includes(v) }
})
</script>

<template>
  <section
    class="min-w-0 rounded-lg border bg-white shadow-sm"
    :class="tone === 'danger' ? 'border-error-200' : 'border-gray-200'"
  >
    <header
      v-if="title || $slots.actions"
      class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3"
    >
      <div class="flex min-w-0 flex-col gap-0.5">
        <AppText v-if="title" size="2xl" weight="semibold" html-tag="h2" class="text-gray-900">{{ title }}</AppText>
        <AppText v-if="description" size="md" class="text-gray-500">{{ description }}</AppText>
      </div>
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
        <slot name="actions" />
      </div>
    </header>
    <div :class="flush ? '' : 'p-4'">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="border-t border-gray-100 px-4 py-3">
      <slot name="footer" />
    </footer>
  </section>
</template>
