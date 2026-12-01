// useIsMobile(): true below 640px (Tailwind `sm`). Use it to drop secondary table columns on phones;
// for everything else prefer responsive Tailwind classes (sm:, lg:).
import { onBeforeUnmount, ref } from 'vue'

export function useIsMobile() {
  const query = window.matchMedia('(max-width: 639px)')
  const isMobile = ref(query.matches)
  const update = (event) => {
    isMobile.value = event.matches
  }
  query.addEventListener('change', update)
  onBeforeUnmount(() => query.removeEventListener('change', update))
  return isMobile
}
