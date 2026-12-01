<script setup>
// Designed empty state (40px icon circle). title = the fact ("No jobs yet"), description = one
// sentence saying what to do and why. Always give a next step: actionLabel (primary) and/or secondaryLabel.
// For "no results for this filter" use title "No jobs match your filters" + secondaryLabel "Clear filters".
import { NButton } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import AppText from './AppText.vue'

const props = defineProps({
  id: { type: String, default: undefined },
  icon: { type: String, default: 'inbox' },
  title: { type: String, required: true },
  description: { type: String, required: true },
  actionLabel: { type: String, default: '' },
  actionIcon: { type: String, default: '' },
  secondaryLabel: { type: String, default: '' },
  /** 'success' for a finished state ("You're all set"); default is neutral gray. */
  tone: { type: String, default: 'default', validator: (v) => ['default', 'success'].includes(v) }
})
const emit = defineEmits(['action', 'secondary'])
const sub = (suffix) => (props.id ? `${props.id}-${suffix}` : undefined)
</script>

<template>
  <div class="flex w-full justify-center px-4 py-10">
    <div :id="id" class="flex max-w-[400px] flex-col items-center gap-4 text-center">
      <div
        class="flex h-10 w-10 items-center justify-center rounded-full"
        :class="tone === 'success' ? 'bg-success-100 text-success-600' : 'bg-gray-100 text-gray-600'"
      >
        <AppIcon :name="icon" :size="20" />
      </div>
      <div class="flex flex-col gap-1">
        <AppText size="lg" weight="semibold" class="text-gray-900">{{ title }}</AppText>
        <AppText size="md" class="text-gray-500">{{ description }}</AppText>
      </div>
      <div v-if="actionLabel || secondaryLabel" class="flex items-center gap-2">
        <NButton v-if="secondaryLabel" :id="sub(`secondary`)" @click="emit('secondary')">{{ secondaryLabel }}</NButton>
        <NButton v-if="actionLabel" :id="sub(`action`)" type="primary" @click="emit('action')">
          <template v-if="actionIcon" #icon><AppIcon :name="actionIcon" :size="16" /></template>
          {{ actionLabel }}
        </NButton>
      </div>
    </div>
  </div>
</template>
