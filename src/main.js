import { createApp } from 'vue'
// Keep this order: Tailwind utilities, then the bundled Inter font. Naive UI injects its own CSS from JS, before these.
import './index.css'
import '@fontsource-variable/inter/wght.css'
import './lib/release-watch.js'
import App from './App.vue'
import router from './router'

// Naive UI is not installed as a plugin (that ships every component): import each one by name where it is used.
createApp(App).use(router).mount('#app')
