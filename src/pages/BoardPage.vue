<script setup>
import { computed, h, onMounted, ref, watch } from 'vue'
import { NButton, NDataTable, NSelect } from 'naive-ui'
import { apiFetch, ssoLogin } from '../lib/auth.js'
import { AppPage, AppSection, AppText, EmptyState, ErrorState, LoadingSkeleton, StatusTag, formatPhone, toast, toUserError, useIsMobile } from '../components/app/index.js'

const state = ref('loading')
const loadError = ref(null)
const pipelines = ref([])
const crew = ref([])
const pipelineId = ref(null)
const jobs = ref([])
const jobsLoading = ref(false)
const picks = ref({})
const saving = ref(null)

async function getJson(path) {
  const res = await apiFetch(path)
  if (!res.ok) throw res
  return res.json()
}

async function init() {
  state.value = 'loading'
  try {
    await ssoLogin()
    const [p, u] = await Promise.all([getJson('api/pipelines'), getJson('api/crew')])
    pipelines.value = p.pipelines
    crew.value = u.users
    state.value = pipelines.value.length ? 'ready' : 'empty'
    if (pipelines.value.length) pipelineId.value = pipelines.value[0].id
  } catch (err) {
    console.error('Board load failed', err)
    loadError.value = err
    state.value = 'error'
  }
}
onMounted(init)

const stageName = computed(() => {
  const p = pipelines.value.find((x) => x.id === pipelineId.value)
  return Object.fromEntries((p?.stages || []).map((s) => [s.id, s.name]))
})

async function loadJobs() {
  if (!pipelineId.value) return
  jobsLoading.value = true
  try {
    jobs.value = (await getJson('api/jobs?pipelineId=' + encodeURIComponent(pipelineId.value))).items
    picks.value = Object.fromEntries(jobs.value.map((j) => [j.id, j.assignedTo]))
  } catch (err) {
    console.error('Jobs load failed', err)
    loadError.value = err
    state.value = 'error'
  } finally {
    jobsLoading.value = false
  }
}
watch(pipelineId, loadJobs)

const crewOptions = computed(() => crew.value.map((u) => ({ label: u.name, value: u.id })))
const crewName = (id) => crew.value.find((u) => u.id === id)?.name

async function dispatch(job) {
  const userId = picks.value[job.id]
  if (!userId) return
  saving.value = job.id
  try {
    const res = await apiFetch(`api/jobs/${job.id}/dispatch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) })
    if (!res.ok) throw res
    const r = await res.json()
    if (!r.applied) {
      toast.error('Not assigned', 'The CRM did not apply the assignment.')
    } else {
      job.assignedTo = r.assignedTo
      toast.success('Job dispatched', `${job.name} is assigned to ${crewName(r.assignedTo) || 'the crew member'}.`)
    }
  } catch (err) {
    console.error('Dispatch failed', err)
    const e = await toUserError(err)
    toast.error(e.title, e.description)
  } finally {
    saving.value = null
  }
}

const allColumns = [
  {
    title: 'Quote request', key: 'name', minWidth: 200,
    render: (row) => h('div', { class: 'flex min-w-0 flex-col' }, [
      h(AppText, { size: 'md', weight: 'medium', class: 'truncate text-primary-600' }, () => row.name),
      h(AppText, { size: 'sm', class: 'truncate text-gray-500' }, () => row.contactName || 'No contact')
    ])
  },
  { title: 'Phone', key: 'phone', width: 150, render: (row) => (row.phone ? formatPhone(row.phone) : '—') },
  { title: 'Stage', key: 'stageId', width: 150, render: (row) => stageName.value[row.stageId] || '—' },
  { title: 'Status', key: 'status', width: 100, render: (row) => h(StatusTag, { status: row.status }) },
  {
    title: 'Crew member', key: 'assignedTo', width: 220,
    render: (row) => h(NSelect, { size: 'small', options: crewOptions.value, value: picks.value[row.id] || null, placeholder: 'Choose crew', onUpdateValue: (v) => (picks.value = { ...picks.value, [row.id]: v }) })
  },
  {
    title: '', key: 'actions', width: 100,
    render: (row) => h(NButton, { text: true, type: 'primary', size: 'tiny', loading: saving.value === row.id, disabled: !picks.value[row.id] || picks.value[row.id] === row.assignedTo, onClick: () => dispatch(row) }, () => 'Dispatch')
  }
]
const isMobile = useIsMobile()
const columns = computed(() => (isMobile.value ? allColumns.filter((c) => ['name', 'assignedTo', 'actions'].includes(c.key)) : allColumns))
</script>

<template>
  <AppPage title="Dispatch board" subtitle="Open quote requests by pipeline: assign each job to a crew member">
    <AppSection>
      <ErrorState v-if="state === 'error'" :error="loadError" @retry="init" />
      <LoadingSkeleton v-else-if="state === 'loading'" variant="table" />
      <EmptyState v-else-if="state === 'empty'" icon="inbox" title="No pipelines yet" description="Create a pipeline in your CRM to see quote requests here." />
      <div v-else class="flex flex-col gap-3">
        <div class="w-full sm:w-64">
          <NSelect v-model:value="pipelineId" size="small" :options="pipelines.map((p) => ({ label: p.name, value: p.id }))" placeholder="Choose a pipeline" />
        </div>
        <LoadingSkeleton v-if="jobsLoading" variant="table" />
        <EmptyState v-else-if="jobs.length === 0" icon="inbox" title="No open quote requests" description="New opportunities in this pipeline appear here." />
        <NDataTable v-else :columns="columns" :data="jobs" :row-key="(row) => row.id" :bordered="false" />
      </div>
    </AppSection>
  </AppPage>
</template>
<!-- rules-prot-1 -->
<!-- rules-signed-1 -->
<!-- rules-rs-1 -->
<!-- rec-prot-1 -->
<!-- rec-prot-2 -->
<!-- rec-rs-1 -->
