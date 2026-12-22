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
      // M1：导入向导 / 配置文件库 / 实例列表已接真实 API；其余页面按 M4 对照原型逐页补齐
      { path: 'import', component: () => import('@/views/Import.vue'), meta: { title: '导入配置' } },
      { path: 'configs', component: () => import('@/views/Configs.vue'), meta: { title: '配置文件' } },
      { path: 'tunnels', component: () => import('@/views/Tunnels.vue'), meta: { title: '隧道' } },
      { path: 'configs/:id', component: () => import('@/views/ConfigDetail.vue'), meta: { title: '配置详情' } },
      { path: 'instances/:id', component: () => import('@/views/InstanceDetail.vue'), meta: { title: '实例详情' } },
      { path: 'instances', component: () => import('@/views/Instances.vue'), meta: { title: '实例' } },
      { path: 'monitoring', component: () => import('@/views/Monitoring.vue'), meta: { title: '监控中心' } },
      { path: 'alerts', component: () => import('@/views/Alerts.vue'), meta: { title: '告警' } },
      { path: 'logs', component: () => import('@/views/LogsCenter.vue'), meta: { title: '日志中心' } },
      { path: 'settings', component: () => import('@/views/Settings.vue'), meta: { title: '系统设置' } },
      { path: 'audit', component: () => import('@/views/Audit.vue'), meta: { title: '审计日志' } },
      { path: 'members', component: () => import('@/views/Members.vue'), meta: { title: '成员与角色' } },
      { path: 'nodes', component: () => import('@/views/Nodes.vue'), meta: { title: '节点' } },
      { path: 'binaries', component: () => import('@/views/Binaries.vue'), meta: { title: 'frpc 程序' } },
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
