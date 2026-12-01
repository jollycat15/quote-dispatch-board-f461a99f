<script setup>
// The dialog for every popup: <AppModal id="x" :show="open" @update:show="open = $event"> with a #header (the title), a
// default body and #footer holding the buttons (padded, right-aligned). The title gets the CRM's round icon: `type`
// default | info | success | warning | error picks its icon and colour; show-header-icon="false" hides it.
// show / @update:show open and close it (v-model:show). width (px, default 483), closable (default true). Every other NModal prop and event (mask-closable, @after-leave, ...)
// passes straight through. Confirmations of a delete: use NPopconfirm instead, never confirm().
import { NModal } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import AppText from './AppText.vue'

defineOptions({ inheritAttrs: false })
const emit = defineEmits(['update:show'])
defineProps({
  id: { type: String, required: true },
  show: { type: Boolean, default: false },
  type: { type: String, default: 'default', validator: (v) => ['default', 'info', 'success', 'warning', 'error'].includes(v) },
  showHeaderIcon: { type: Boolean, default: true },
  closable: { type: Boolean, default: true },
  width: { type: Number, default: 483 }
})

const ICON = { default: 'info', info: 'info', success: 'check-circle', warning: 'alert-triangle', error: 'trash' }
const CHIP = {
  default: 'bg-gray-100 text-gray-600',
  info: 'bg-primary-100 text-primary-700',
  success: 'bg-success-100 text-success-700',
  warning: 'bg-warning-100 text-warning-600',
  error: 'bg-error-100 text-error-700'
}
</script>

<template>
  <NModal
    v-bind="$attrs"
    :id="id"
    :show="show"
    :aria-labelledby="$slots.header ? `${id}-title` : undefined"
    preset="card"
    class="app-modal"
    :closable="closable"
    @update:show="emit('update:show', $event)"
    header-style="padding: 16px 16px 0"
    content-style="padding: 16px; max-height: calc(100vh - 160px); overflow-y: auto"
    footer-style="padding: 0"
    :style="{ width: `${width}px`, maxWidth: 'calc(100vw - 24px)' }"
  >
    <template v-if="$slots.header" #header>
      <div class="flex items-center gap-2">
        <span v-if="showHeaderIcon" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" :class="CHIP[type]">
          <AppIcon :name="ICON[type]" :size="16" />
        </span>
        <AppText :id="`${id}-title`" size="xl" weight="semibold" html-tag="div" class="min-w-0 pr-8 text-gray-900"><slot name="header" /></AppText>
      </div>
    </template>
    <slot />
    <template v-if="$slots.footer" #footer>
      <div class="flex items-center justify-end gap-3 px-4 py-3"><slot name="footer" /></div>
    </template>
  </NModal>
</template>
