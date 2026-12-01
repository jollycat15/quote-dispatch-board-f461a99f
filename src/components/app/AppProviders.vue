<script setup>
// Required root of every app (src/App.vue): mounts the Naive theme and the providers that dialogs, toasts, the loading
// bar and modals need. Anything that calls useDialog()/useLoadingBar() must
// render beneath it. Do not add another NConfigProvider or NMessageProvider. For toasts use toast.success(...) from toast.js
// (one API, works anywhere, shown by the host below); do not call useMessage()/useNotification() yourself.
import { defineComponent, h, watch } from 'vue'
import { enUS, NAlert, NConfigProvider, NDialogProvider, NLoadingBarProvider, NMessageProvider, NModalProvider, NNotificationProvider, useNotification } from 'naive-ui'
import { themeOverrides } from '../../theme/ghl-theme.js'
import AppIcon from './AppIcon.vue'
import { toastQueue } from './toast.js'

// Date pickers show dd / MM / yyyy and MM / yyyy (the CRM's formats); pass `format` to change one. monthFormat/yearFormat
// only label the calendar header.
const locale = {
  ...enUS,
  DatePicker: { ...enUS.DatePicker, dateFormat: 'dd / MM / yyyy', monthTypeFormat: 'MM / yyyy' }
}

// Drains the toast.js queue into Naive notifications (a tinted NAlert, top-right, 5 s). Renders nothing; it only has to
// sit inside NNotificationProvider so every screen, with or without AppPage, shows its toasts.
const TOAST_ICON = { success: 'check-circle', error: 'x-circle', warning: 'alert-triangle', info: 'info' }
const ToastHost = defineComponent({
  setup() {
    const notification = useNotification()
    let toastCount = 0
    watch(
      () => toastQueue.length,
      () => {
        while (toastQueue.length) {
          const t = toastQueue.shift()
          toastCount += 1
          const instance = notification.create({
            duration: 5000,
            closable: false,
            content: () =>
              h(
                NAlert,
                {
                  id: `app-toast-${toastCount}`,
                  class: 'app-alert-toast',
                  type: t.type,
                  title: t.title,
                  closable: true,
                  onClose: () => instance.destroy()
                },
                {
                  icon: () => h(AppIcon, { name: TOAST_ICON[t.type], size: 20 }),
                  ...(t.description ? { default: () => t.description } : {})
                }
              )
          })
        }
      },
      { immediate: true }
    )
    return () => null
  }
})
</script>

<template>
  <NConfigProvider abstract :theme-overrides="themeOverrides" :locale="locale" preflight-style-disabled>
    <NLoadingBarProvider>
      <NDialogProvider>
        <NNotificationProvider placement="top-right" :max="3">
          <ToastHost />
          <NMessageProvider>
            <NModalProvider>
              <div class="app-root font-sans">
                <slot />
              </div>
            </NModalProvider>
          </NMessageProvider>
        </NNotificationProvider>
      </NDialogProvider>
    </NLoadingBarProvider>
  </NConfigProvider>
</template>
