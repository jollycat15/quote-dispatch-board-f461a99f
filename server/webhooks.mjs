/** Map of GHL webhook event type -> async (payload, c) => void. Add handlers here, e.g.:
 * export const webhookHandlers = {
 *   ContactCreate: async (payload, c) => { ... }
 * }
 */
import { ghl } from './ghl/index.mjs'
import { log } from './log.mjs'

export const webhookHandlers = {
  AppointmentCreate: async (payload, c) => {
    const locationId = payload?.locationId
    const contactId = payload?.appointment?.contactId
    if (!locationId || !contactId) return
    try {
      await ghl.call('contacts.add-tags', { c, resourceId: locationId, path: { contactId }, body: { tags: ['appointment-booked'] } })
    } catch (err) {
      log.error('appointment tag failed', { locationId, contactId })
    }
  }
}
