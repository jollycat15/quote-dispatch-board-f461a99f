<script setup>
// App shell: the page nav lives here; every page in src/pages/ renders its own AppPage (see get-skeleton).
import { AppProviders } from './components/app/index.js'
</script>

<template>
  <AppProviders>
    <nav aria-label="App pages" class="flex gap-1 overflow-x-auto border-0 border-b border-solid border-gray-200 bg-white px-4">
      <RouterLink
        to="/board"
        class="whitespace-nowrap rounded-t-md border-0 border-b-2 border-solid border-transparent px-3 py-3 text-sm font-medium text-gray-600 no-underline hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-300"
        active-class="!border-primary-600 !text-primary-600"
      >
        Dispatch board
      </RouterLink>
      <RouterLink
        to="/appointments"
        class="whitespace-nowrap rounded-t-md border-0 border-b-2 border-solid border-transparent px-3 py-3 text-sm font-medium text-gray-600 no-underline hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-300"
        active-class="!border-primary-600 !text-primary-600"
      >
        Appointments
      </RouterLink>
    </nav>
    <RouterView />
  </AppProviders>
</template>
