<script setup>
// Bottom bar that appears only while a form has unsaved changes: Discard + Save changes (one primary).
// Place it as the LAST child of <AppPage>; it reserves its own space. On save success call
// toast.success('Settings saved', 'Your ... settings have been updated.'); on failure toast.error(...).
import { NButton } from 'naive-ui'
import AppText from './AppText.vue'

defineProps({
  dirty: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  message: { type: String, default: 'You have unsaved changes' },
  saveLabel: { type: String, default: 'Save changes' },
  discardLabel: { type: String, default: 'Discard' }
})
const emit = defineEmits(['save', 'discard'])
</script>

<template>
  <div v-if="dirty || saving" class="h-16" aria-hidden="true" />
  <Transition
    enter-active-class="transition duration-150 ease-out"
    enter-from-class="translate-y-2 opacity-0"
    leave-active-class="transition duration-100 ease-in"
    leave-to-class="translate-y-2 opacity-0"
  >
    <div
      v-if="dirty || saving"
      role="region"
      aria-label="Unsaved changes"
      class="fixed inset-x-0 bottom-0 z-10 flex items-center justify-end gap-2 border-t border-gray-200 bg-white px-4 py-3 shadow-lg"
    >
      <div class="mr-auto hidden sm:block">
        <AppText size="lg" class="text-gray-600">{{ message }}</AppText>
      </div>
      <NButton id="save-bar-discard" :disabled="saving" @click="emit('discard')">{{ discardLabel }}</NButton>
      <NButton id="save-bar-save" type="primary" :loading="saving" @click="emit('save')">{{ saveLabel }}</NButton>
    </div>
  </Transition>
</template>
