<script setup>
// Shimmer that mirrors the layout being loaded (the CRM uses skeletons, not spinners, for pages).
// variant: 'table' (header row + rows), 'list' (rows with avatar), 'form' (label + field pairs),
// 'cards' (a row of stat tiles). Keep the real page header and toolbar visible while this shows.
import { NSkeleton } from 'naive-ui'

const props = defineProps({
  id: { type: String, default: undefined },
  variant: { type: String, default: 'table', validator: (v) => ['table', 'list', 'form', 'cards'].includes(v) },
  rows: { type: Number, default: 5 }
})
const sub = (suffix) => (props.id ? `${props.id}-${suffix}` : undefined)
</script>

<template>
  <div role="status" aria-live="polite" aria-label="Loading">
    <div v-if="variant === 'table'" class="overflow-hidden rounded border border-gray-200">
      <div class="flex h-10 items-center gap-6 border-b border-gray-200 bg-gray-50 px-3">
        <NSkeleton :id="sub(`head-1`)" round width="20%" height="10px" />
        <NSkeleton :id="sub(`head-2`)" round width="15%" height="10px" />
        <NSkeleton :id="sub(`head-3`)" round width="12%" height="10px" />
      </div>
      <div v-for="n in rows" :key="n" class="flex h-12 items-center gap-6 border-b border-gray-100 px-3 last:border-b-0">
        <NSkeleton :id="sub(`row-${n}-a`)" round width="24%" height="12px" />
        <NSkeleton :id="sub(`row-${n}-b`)" round width="16%" height="12px" />
        <NSkeleton :id="sub(`row-${n}-c`)" round width="10%" height="12px" />
      </div>
    </div>
    <div v-else-if="variant === 'list'" class="flex flex-col">
      <div v-for="n in rows" :key="n" class="flex items-center gap-3 border-b border-gray-100 py-3 last:border-b-0">
        <NSkeleton :id="sub(`avatar-${n}`)" round width="32px" height="32px" />
        <div class="flex flex-1 flex-col gap-2">
          <NSkeleton :id="sub(`line-${n}-a`)" round width="40%" height="12px" />
          <NSkeleton :id="sub(`line-${n}-b`)" round width="25%" height="10px" />
        </div>
      </div>
    </div>
    <div v-else-if="variant === 'form'" class="flex flex-col gap-5">
      <div v-for="n in rows" :key="n" class="flex flex-col gap-2">
        <NSkeleton :id="sub(`label-${n}`)" round width="25%" height="12px" />
        <NSkeleton :id="sub(`field-${n}`)" width="100%" height="32px" />
      </div>
    </div>
    <div v-else class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div v-for="n in rows" :key="n" class="flex flex-col gap-2 rounded-lg border border-gray-200 bg-white p-4">
        <NSkeleton :id="sub(`card-${n}-a`)" round width="50%" height="12px" />
        <NSkeleton :id="sub(`card-${n}-b`)" round width="35%" height="24px" />
      </div>
    </div>
  </div>
</template>
