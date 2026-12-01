<script setup>
import { computed, h, onMounted, ref, watch } from 'vue'
import { NDataTable, NSelect } from 'naive-ui'
import { apiFetch, ssoLogin } from '../lib/auth.js'
import { AppPage, AppSection, EmptyState, ErrorState, LoadingSkeleton, StatusTag, formatDate, useIsMobile } from '../components/app/index.js'

const state = ref('loading')
const loadError = ref(null)
const calendars = ref([])
const calendarId = ref(null)
const items = ref([])
const listLoading = ref(false)

async function getJson(path) {
  const res = await apiFetch(path)
  if (!res.ok) throw res
  return res.json()
}

async function init() {
  state.value = 'loading'
  try {
    await ssoLogin()
    calendars.value = (await getJson('api/calendars')).calendars
    state.value = calendars.value.length ? 'ready' : 'empty'
    if (calendars.value.length) calendarId.value = calendars.value[0].id
  } catch (err) {
    console.error('Appointments load failed', err)
    loadError.value = err
    state.value = 'error'
  }
}
onMounted(init)

async function loadItems() {
  if (!calendarId.value) return
  listLoading.value = true
  const start = Date.now()
  const end = start + 7 * 24 * 60 * 60 * 1000
  try {
    items.value = (await getJson(`api/appointments?calendarId=${encodeURIComponent(calendarId.value)}&startTime=${start}&endTime=${end}`)).items
  } catch (err) {
    console.error('Appointments list failed', err)
    loadError.value = err
    state.value = 'error'
  } finally {
    listLoading.value = false
  }
}
watch(calendarId, loadItems)

const allColumns = [
  { title: 'Contact', key: 'contactName', minWidth: 180, render: (row) => h('span', { class: 'font-medium text-primary-600' }, row.contactName || 'Unknown contact') },
  { title: 'Appointment', key: 'title', minWidth: 180 },
  { title: 'Starts', key: 'startTime', width: 180, render: (row) => formatDate(row.startTime) },
  { title: 'Status', key: 'status', width: 120, render: (row) => (row.status ? h(StatusTag, { status: row.status }) : '—') }
]
const isMobile = useIsMobile()
const columns = computed(() => (isMobile.value ? allColumns.filter((c) => ['contactName', 'status'].includes(c.key)) : allColumns))
</script>

<template>
  <AppPage title="Appointments" subtitle="Booked appointments for the next 7 days">
    <AppSection>
      <ErrorState v-if="state === 'error'" :error="loadError" @retry="init" />
      <LoadingSkeleton v-else-if="state === 'loading'" variant="table" />
      <EmptyState v-else-if="state === 'empty'" icon="calendar" title="No calendars yet" description="Create an active calendar in your CRM to see appointments here." />
      <div v-else class="flex flex-col gap-3">
        <div class="w-full sm:w-64">
          <NSelect v-model:value="calendarId" size="small" :options="calendars.map((c) => ({ label: c.name, value: c.id }))" placeholder="Choose a calendar" />
        </div>
        <LoadingSkeleton v-if="listLoading" variant="table" />
        <EmptyState v-else-if="items.length === 0" icon="calendar" title="No appointments this week" description="Appointments booked in the next 7 days appear here." />
        <NDataTable v-else :columns="columns" :data="items" :row-key="(row) => row.id" :bordered="false" />
      </div>
    </AppSection>
  </AppPage>
</template>
