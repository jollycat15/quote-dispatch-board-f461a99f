import { createRouter, createWebHistory } from 'vue-router'

import BoardPage from './pages/BoardPage.vue'
import AppointmentsPage from './pages/AppointmentsPage.vue'

const routes = [
  { path: '/', alias: '/pages/', redirect: '/board' },
  { path: '/board', alias: '/pages/board', component: BoardPage },
  { path: '/appointments', alias: '/pages/appointments', component: AppointmentsPage }
]

export default createRouter({ history: createWebHistory(import.meta.env.BASE_URL), routes })
