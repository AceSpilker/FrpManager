import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

import { TOKEN_KEY } from '@/utils/request'
import { useUserStore } from '@/stores/user'

const routes: RouteRecordRaw[] = [
  { path: '/login', component: () => import('@/views/Login.vue'), meta: { bare: true } },
  { path: '/sso-callback', component: () => import('@/views/SsoCallback.vue'), meta: { bare: true } },
  { path: '/403', component: () => import('@/views/Forbidden.vue'), meta: { bare: true } },
  {
    path: '/',
    component: () => import('@/layouts/AdminLayout.vue'),
    children: [
      { path: '', redirect: '/dashboard' },
      { path: 'dashboard', component: () => import('@/views/Dashboard.vue'), meta: { title: '仪表盘' } },
      // 其余页面（实例 / 隧道 / …）按 M4 计划在原型的对照下逐页补齐；先以占位页挂进菜单
      {
        path: ':page',
        component: () => import('@/views/PageStub.vue'),
        props: true,
      },
    ],
  },
  { path: '/:pathMatch(.*)*', component: () => import('@/views/NotFound.vue'), meta: { bare: true } },
]

const router = createRouter({ history: createWebHashHistory(), routes })

router.beforeEach(async (to) => {
  if (to.meta.bare) return true
  if (!localStorage.getItem(TOKEN_KEY)) return { path: '/login', query: { back: to.fullPath } }
  const store = useUserStore()
  if (!store.loaded) {
    try {
      await store.fetchProfile()
    } catch {
      return { path: '/login' }
    }
  }
  return true
})

router.afterEach((to) => {
  const t = to.meta.title as string | undefined
  document.title = t ? `${t} · FrpManager` : 'FrpManager'
})

export default router
