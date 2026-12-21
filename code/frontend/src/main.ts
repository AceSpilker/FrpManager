import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import './styles/main.css'

// 视觉完全由原型的 prototype.css / frp.css + Element 覆盖层（el.css / ep-overrides.css）提供；
// 表单控件用原型同款原生类（finput / fselect / switch / cbx），与原型像素一致。
createApp(App).use(createPinia()).use(router).mount('#app')
