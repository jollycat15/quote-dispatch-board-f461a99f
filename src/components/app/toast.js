// toast.success('Settings saved', 'Your reminder settings have been updated.') from anywhere.
// <AppProviders> (ToastHost) shows queued toasts as Naive notifications (a tinted NAlert, top-right, 5 s), the CRM's save/error pattern.
import { reactive } from 'vue'

export const toastQueue = reactive([])

function push(type, title, description) {
  toastQueue.push({ type, title, description })
}

export const toast = {
  success: (title, description) => push('success', title, description),
  error: (title, description) => push('error', title, description),
  warning: (title, description) => push('warning', title, description),
  info: (title, description) => push('info', title, description)
}
