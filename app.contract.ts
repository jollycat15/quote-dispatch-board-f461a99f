// app.contract.ts
export default {
  webhookEvents: ['AppointmentCreate'],
  pages: [
    { path: '/', name: 'Dispatch', mountPosition: 'SIDE_NAV', visibleOn: 'SUB_ACCOUNT' }
  ]
}