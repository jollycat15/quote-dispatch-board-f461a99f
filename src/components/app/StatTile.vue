<script setup>
// KPI tile: icon chip + label + value + one line of context (hint and/or delta). A number on its own is not
// a tile; always give a hint ("Last 30 days", "32% of requests") or a delta ("+12%" with trend).
// Lay tiles out with: <div class="grid grid-cols-2 gap-3 lg:grid-cols-4"> (three tiles: grid-cols-1 sm:grid-cols-3).
// On phones the icon sits above the label so two tiles fit side by side.
import { NSkeleton } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import AppText from './AppText.vue'

const props = defineProps({
  id: { type: String, default: undefined },
  label: { type: String, required: true },
  value: { type: [String, Number], default: '' },
  icon: { type: String, default: '' },
  tone: { type: String, default: 'primary', validator: (v) => ['primary', 'success', 'warning', 'error', 'gray'].includes(v) },
  hint: { type: String, default: '' },
  delta: { type: String, default: '' },
  trend: { type: String, default: 'up', validator: (v) => ['up', 'down', 'flat'].includes(v) },
  loading: { type: Boolean, default: false }
})

const CHIP = {
  primary: 'bg-primary-50 text-primary-700',
  success: 'bg-success-50 text-success-700',
  warning: 'bg-warning-50 text-warning-700',
  error: 'bg-error-50 text-error-700',
  gray: 'bg-gray-100 text-gray-600'
}
const DELTA = { up: 'text-success-700', down: 'text-error-700', flat: 'text-gray-600' }
const sub = (suffix) => (props.id ? `${props.id}-${suffix}` : undefined)
</script>

<template>
  <div class="flex min-w-0 flex-col items-start gap-3 rounded-lg border border-gray-200 bg-white p-4 shadow-sm sm:flex-row">
    <div v-if="icon" class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" :class="CHIP[tone]">
      <AppIcon :name="icon" :size="20" />
    </div>
    <div class="flex min-w-0 flex-1 flex-col gap-1">
      <AppText size="lg" weight="medium" class="text-gray-500">{{ label }}</AppText>
      <template v-if="loading">
        <NSkeleton :id="sub(`value-skeleton`)" round width="50%" height="20px" />
        <NSkeleton :id="sub(`hint-skeleton`)" round width="40%" height="12px" />
      </template>
      <template v-else>
        <AppText type="display" size="xs" weight="semibold" class="text-gray-900">{{ value }}</AppText>
        <div v-if="hint || delta" class="flex flex-wrap items-center gap-x-1">
          <AppText v-if="delta" size="sm" weight="semibold" :class="DELTA[trend]">{{ delta }}</AppText>
          <AppText v-if="hint" size="sm" class="text-gray-500">{{ hint }}</AppText>
        </div>
      </template>
    </div>
  </div>
</template>
