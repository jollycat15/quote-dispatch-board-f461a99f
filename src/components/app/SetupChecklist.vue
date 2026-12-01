<script setup>
// Setup guide card: progress ("2 of 4 complete") + ordered steps. Done steps show a check; the first
// open step is expanded with its description and ONE primary CTA; later steps show a quiet link.
// steps: [{ id, title, description, done, actionLabel }]. Emits action(step).
import { computed } from 'vue'
import { NButton, NProgress } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import AppText from './AppText.vue'

const props = defineProps({
  id: { type: String, default: undefined },
  title: { type: String, default: 'Finish setting up' },
  description: { type: String, default: '' },
  steps: { type: Array, required: true }
})
const emit = defineEmits(['action'])

const doneCount = computed(() => props.steps.filter((s) => s.done).length)
const percent = computed(() => Math.round((doneCount.value / Math.max(props.steps.length, 1)) * 100))
const currentId = computed(() => (props.steps.find((s) => !s.done) || {}).id)
const sub = (suffix) => (props.id ? `${props.id}-${suffix}` : undefined)
</script>

<template>
  <section class="rounded-lg border border-gray-200 bg-white shadow-sm">
    <header class="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
      <div class="flex min-w-0 flex-col gap-0.5">
        <AppText size="2xl" weight="semibold" html-tag="h2" class="text-gray-900">{{ title }}</AppText>
        <AppText v-if="description" size="md" class="text-gray-500">{{ description }}</AppText>
      </div>
      <div class="flex w-40 items-center gap-2">
        <div class="flex-1">
          <NProgress :id="sub(`progress`)" type="line" :percentage="percent" :show-indicator="false" :height="6" />
        </div>
        <AppText size="sm" weight="medium" class="whitespace-nowrap text-gray-600">{{ doneCount }} of {{ steps.length }}</AppText>
      </div>
    </header>
    <ol>
      <li
        v-for="(step, index) in steps"
        :key="step.id"
        class="flex items-start gap-3 border-b border-gray-100 px-4 py-3 last:border-b-0"
        :class="step.id === currentId ? 'bg-primary-25' : ''"
      >
        <div
          class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
          :class="
            step.done
              ? 'bg-success-50 text-success-700'
              : step.id === currentId
                ? 'bg-primary-600 text-white'
                : 'border border-gray-300 text-gray-500'
          "
        >
          <AppIcon v-if="step.done" name="check" :size="14" />
          <span v-else>{{ index + 1 }}</span>
        </div>
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <AppText size="lg" weight="semibold" :class="step.done ? 'text-gray-500' : 'text-gray-900'">
            {{ step.title }}
          </AppText>
          <AppText v-if="step.id === currentId && step.description" size="md" class="text-gray-600">
            {{ step.description }}
          </AppText>
          <div v-if="step.id === currentId && step.actionLabel" class="mt-2">
            <NButton :id="sub(`${step.id}-action`)" type="primary" @click="emit('action', step)">
              {{ step.actionLabel }}
            </NButton>
          </div>
        </div>
        <NButton
          v-if="!step.done && step.id !== currentId && step.actionLabel"
          :id="sub(`${step.id}-link`)"
          text
          type="primary"
          size="small"
          @click="emit('action', step)"
        >
          {{ step.actionLabel }}
        </NButton>
      </li>
    </ol>
  </section>
</template>
