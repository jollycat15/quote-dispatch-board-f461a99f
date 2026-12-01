<script setup>
// Table footer: "Rows per page" picker, the "11-20 of 100" range and the page buttons.
// <AppPagination v-model:page="page" v-model:page-size="pageSize" :total="rows.length" />
// pageSizes defaults to [10, 25, 50]. Changing the page size goes back to page 1.
import { computed, watch } from 'vue'
import { NPagination, NSelect } from 'naive-ui'
import AppText from './AppText.vue'
import { useIsMobile } from './media.js'

const props = defineProps({
  page: { type: Number, default: 1 },
  pageSize: { type: Number, default: 10 },
  total: { type: Number, required: true },
  pageSizes: { type: Array, default: () => [10, 25, 50] }
})
const emit = defineEmits(['update:page', 'update:pageSize'])
// Phones show 5 page slots so "Previous", the pages and "Next" fit on one row.
const isMobile = useIsMobile()

const options = computed(() => props.pageSizes.map((size) => ({ label: String(size), value: size })))
const range = computed(() => {
  if (!props.total) return '0 of 0'
  const from = (props.page - 1) * props.pageSize + 1
  const to = Math.min(props.page * props.pageSize, props.total)
  return `${from}-${to} of ${props.total}`
})

// A page past the last one (rows deleted, filter applied, page size raised) snaps back to the last page.
watch(
  () => [props.total, props.pageSize],
  () => {
    const last = Math.max(1, Math.ceil(props.total / props.pageSize))
    // total is 0 while the list loads; clamping then would throw away a page restored from the URL.
    if (props.total > 0 && props.page > last) emit('update:page', last)
  },
  { immediate: true }
)

function onPageSize(size) {
  emit('update:pageSize', size)
  emit('update:page', 1)
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
    <div class="flex items-center gap-2">
      <AppText size="md" class="whitespace-nowrap text-gray-600">Rows per page</AppText>
      <NSelect class="w-20" aria-label="Rows per page" size="small" :value="pageSize" :options="options" :consistent-menu-width="false" @update:value="onPageSize" />
      <AppText size="md" class="whitespace-nowrap text-gray-600">{{ range }}</AppText>
    </div>
    <NPagination
      :page="page"
      :page-size="pageSize"
      :item-count="total"
      :page-slot="isMobile ? 5 : 7"
      @update:page="emit('update:page', $event)"
    >
      <template #prev>Previous</template>
      <template #next>Next</template>
    </NPagination>
  </div>
</template>
