<script setup>
// Shows a failed load in user language. Pass the raw failure as :error (a Response with !res.ok, a thrown
// Error or a status number); it is mapped by toUserError() (which also knows the ssoLogin()/apiFetch() codes
// and the server's { error } codes). A response body is NEVER printed; a plain Error's own message is the detail line. variant="block" replaces the content area (default);
// variant="banner" sits above content that still works. A sign-in failure reloads.
import { computed, ref, watch } from 'vue'
import { NAlert, NButton } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import AppText from './AppText.vue'
import { readServerError, toUserError } from './errors.js'

const props = defineProps({
  id: { type: String, default: undefined },
  error: { type: null, default: null },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  variant: { type: String, default: 'block', validator: (v) => ['block', 'banner'].includes(v) }
})
const emit = defineEmits(['retry'])

// A failed Response carries the server's error code in its JSON body; read it (async) to pick the right message.
// Clear the old code as soon as the error changes, and drop a read that a newer error has replaced, so a slower
// earlier response can never put its message back on screen.
const serverError = ref('')
watch(
  () => props.error,
  async (error, _previous, onCleanup) => {
    let replaced = false
    onCleanup(() => {
      replaced = true
    })
    serverError.value = ''
    const code = await readServerError(error)
    if (!replaced) serverError.value = code
  },
  { immediate: true }
)

const info = computed(() => {
  const mapped = toUserError(props.error, serverError.value)
  return {
    ...mapped,
    title: props.title || mapped.title,
    description: props.description || mapped.description
  }
})

function onAction() {
  if (info.value.kind === 'auth') window.location.reload()
  else emit('retry')
}
const sub = (suffix) => (props.id ? `${props.id}-${suffix}` : undefined)
</script>

<template>
  <NAlert v-if="variant === 'banner'" :id="id" type="error" :title="info.title" class="max-w-full">
    <template #icon><AppIcon name="x-circle" :size="20" /></template>
    {{ info.description }}
    <div v-if="info.actionLabel" class="mt-1">
      <NButton :id="sub(`action`)" text type="error" size="small" @click="onAction">{{ info.actionLabel }}</NButton>
    </div>
  </NAlert>
  <div v-else class="flex w-full justify-center px-4 py-10">
    <div :id="id" class="flex max-w-[400px] flex-col items-center gap-4 text-center">
      <div class="flex h-10 w-10 items-center justify-center rounded-full bg-error-100 text-error-600">
        <AppIcon name="info" :size="20" />
      </div>
      <div class="flex flex-col gap-1">
        <AppText size="lg" weight="semibold" class="text-gray-900">{{ info.title }}</AppText>
        <AppText size="md" class="text-gray-500">{{ info.description }}</AppText>
      </div>
      <NButton v-if="info.actionLabel" :id="sub(`action`)" @click="onAction">{{ info.actionLabel }}</NButton>
    </div>
  </div>
</template>
