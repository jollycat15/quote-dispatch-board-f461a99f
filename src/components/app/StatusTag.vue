<script setup>
// Status pill (soft, borderless, round) with the CRM's colour meaning. Pass the raw status string; the
// label is the humanised status ("needs_reminder" -> "Needs reminder") unless you pass `label`.
// Unknown statuses fall back to gray: map yours with `tones`. Pass `color` only to override (valid: gray primary success warning
// error blue; green, red and orange are accepted as success, error and warning).
import { computed } from 'vue'
import { NTag } from 'naive-ui'
import tokens from '../../theme/tokens.json'

const props = defineProps({
  id: { type: String, default: undefined },
  status: { type: String, default: '' },
  label: { type: String, default: '' },
  color: { type: String, default: '' },
  /** Your own statuses -> colour, e.g. { quoted: 'primary', on_hold: 'warning' }; checked before the built-in map. */
  tones: { type: Object, default: () => ({}) }
})

const COLOR_BY_STATUS = {
  // done / healthy
  active: 'success', booked: 'success', completed: 'success', complete: 'success', connected: 'success', delivered: 'success',
  enabled: 'success', healthy: 'success', paid: 'success', published: 'success', reviewed: 'success',
  replied: 'success', success: 'success', won: 'success',
  // open / in flight
  new: 'primary', open: 'primary', scheduled: 'primary', sent: 'primary', processing: 'primary', info: 'primary',
  // needs attention
  pending: 'warning', in_progress: 'warning', paused: 'warning', needs_reminder: 'warning',
  needs_attention: 'warning', waiting: 'warning', expiring: 'warning',
  // failed / stopped
  failed: 'error', error: 'error', cancelled: 'error', canceled: 'error', disconnected: 'error',
  bounced: 'error', lost: 'error', overdue: 'error', opted_out: 'error', expired: 'error',
  // neutral
  draft: 'gray', closed: 'gray', archived: 'gray', inactive: 'gray', disabled: 'gray', refunded: 'gray', unknown: 'gray'
}
// Colour name -> NTag type. Anything else renders gray (the default type).
const TYPE_BY_COLOR = {
  primary: 'primary', info: 'primary', success: 'success', green: 'success',
  warning: 'warning', orange: 'warning', error: 'error', red: 'error', gray: 'default', default: 'default'
}

// A missing status (CRM payloads often omit it) reads as "Unknown" in gray instead of throwing.
const key = computed(() => String(props.status ?? '').toLowerCase().replace(/[\s-]+/g, '_') || 'unknown')
const tagColor = computed(() => props.color || props.tones[key.value] || COLOR_BY_STATUS[key.value] || 'gray')
const tagType = computed(() => TYPE_BY_COLOR[tagColor.value] || 'default')
// blue is its own palette (blue-700 on blue-50), not the primary tint.
const BLUE = { color: tokens.palettes.blue[50], textColor: tokens.palettes.blue[700] }
const tagTone = computed(() => (tagColor.value === 'blue' ? BLUE : undefined))
const text = computed(() => {
  if (props.label) return props.label
  const words = key.value.replace(/_/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
})
</script>

<template>
  <span class="inline-flex max-w-full">
    <NTag :id="id" size="small" round :bordered="false" :type="tagType" :color="tagTone">
      {{ text }}
    </NTag>
  </span>
</template>
