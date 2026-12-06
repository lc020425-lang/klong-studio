import { createApp } from 'vue'
import './icons'
import AccountShell from './components/AccountShell.vue'
import './styles.css'

const token = document.querySelector<HTMLMetaElement>('meta[name="klong-token"]')?.content
if (token && token !== '__KLONG_TOKEN__') {
  import('./App.vue').then(({ default: App }) => createApp(App).mount('#app'))
} else {
  createApp(AccountShell).mount('#app')
}
