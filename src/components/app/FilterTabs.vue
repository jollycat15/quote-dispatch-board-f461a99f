<script setup>
// Segmented filter for one list (the CRM's own segment control), with an optional count pill per option. Use it for
// 2-6 mutually exclusive views of the SAME list ("All", "Needs reminder", "Reviewed"). Never build filters from
// NButtons. Switching whole pages/sections = NTabs.
import { NRadioButton, NRadioGroup } from 'naive-ui'

const props = defineProps({
  id: { type: String, default: undefined },
  /** Accessible name of the group (what is being filtered), e.g. 'Filter jobs'. */
  ariaLabel: { type: String, default: 'Filter' },
  modelValue: { type: [String, Number], required: true },
  /** [{ value: 'all', label: 'All', count: 128 }] — count is optional. */
  options: { type: Array, required: true }
})
const emit = defineEmits(['update:modelValue'])
const sub = (suffix) => (props.id ? `${props.id}-${suffix}` : undefined)
</script>

<template>
  <div class="max-w-full overflow-x-auto whitespace-nowrap">
    <NRadioGroup :id="id" :aria-label="ariaLabel" :value="modelValue" size="small" @update:value="emit('update:modelValue', $event)">
      <NRadioButton v-for="option in options" :id="sub(`${option.value}`)" :key="option.value" :value="option.value">
        {{ option.label }}
        <span
          v-if="option.count !== undefined && option.count !== null"
          class="ml-1.5 inline-flex min-w-5 justify-center rounded-full px-1.5 text-sm font-medium leading-5"
          :class="modelValue === option.value ? 'bg-primary-100 text-primary-700' : 'bg-gray-100 text-gray-700'"
        >
          {{ option.count }}
        </span>
      </NRadioButton>
    </NRadioGroup>
  </div>
</template>
