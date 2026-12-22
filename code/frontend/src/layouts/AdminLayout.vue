<template>
  <div class="app" :class="{ mini: mini }">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-logo">FM</div>
        <div class="brand-text">
          <div class="brand-name">FrpManager</div>
          <div class="brand-sub">frp 穿透管理平台 · V1.0</div>
        </div>
      </div>
      <nav class="menu" aria-label="主导航">
        <template v-for="g in store.menus" :key="g.label">
          <div class="menu-label">{{ g.label }}</div>
          <router-link v-for="it in g.items" :key="it.key" class="mi"
                       :class="{ active: isActive(it) }" :to="it.path" :title="it.title">
            <Icon :name="it.icon" /><span>{{ it.title }}</span>
          </router-link>
        </template>
      </nav>
      <div class="side-foot">
        <div class="side-status">
          <div class="ss-head"><span class="dot" :class="eng.alive ? 'dot-green' : 'dot-amber pulse'" />frp-engine {{ eng.alive ? '在线' : '离线' }}</div>
          <div class="ss-row"><span>实例</span><b>{{ instTotal }} / 期望 {{ enabledTotal }}</b></div>
          <div class="ss-row"><span>基座 Prism</span><b style="color:var(--t3)">未连接</b></div>
        </div>
      </div>
    </aside>

    <header class="topbar">
      <button class="icon-btn" title="收起 / 展开侧栏" @click="mini = !mini"><Icon name="panel-left" /></button>
      <div class="crumbs"><span>{{ groupLabel }}</span><span class="sep">/</span><b>{{ pageTitle }}</b></div>
      <div class="tb-right">
        <div class="search"><Icon name="search" /><span>搜索实例、隧道、节点、配置…</span><kbd>⌘K</kbd></div>
        <button class="btn btn-primary" @click="$router.push('/import')"><Icon name="plus" />导入配置</button>
        <button class="icon-btn" title="告警通知" @click="$router.push('/alerts')">
          <Icon name="bell" /><span v-if="eng.alertsFiring > 0" class="dot-badge" :title="`${eng.alertsFiring} 条告警待处理`" />
        </button>
        <div class="user" @click="doLogout" title="退出登录">
          <div class="avatar">{{ (store.info?.nickname || store.info?.userName || '?').slice(0, 1) }}</div>
          <div class="user-text">
            <div class="user-name">{{ store.info?.nickname || store.info?.userName }}</div>
            <div class="user-role">{{ store.info?.roles?.[0] || '成员' }}</div>
          </div>
          <Icon name="chevron-down" :size="14" />
        </div>
      </div>
    </header>

    <main class="page"><router-view /></main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import Icon from '@/components/Icon.vue'
import { listInstances } from '@/api/frp'
import { openStream } from '@/utils/stream'
import { useUserStore } from '@/stores/user'

const store = useUserStore()
const route = useRoute()
const router = useRouter()
const mini = ref(false)
const instTotal = ref(0)
const enabledTotal = ref(0)
const eng = reactive({ alive: false, hbAt: null as string | null, pid: null as number | null, alertsFiring: 0 })

const groupLabel = computed(() => {
  const seg = '/' + (route.path.split('/')[1] || '')
  for (const g of store.menus) if (g.items.some(i => i.path === seg || i.path === route.path)) return g.label
  return 'FrpManager'
})
const pageTitle = computed(() => (route.meta.title as string) || 'FrpManager')
const isActive = (it: { path: string }) => route.path === it.path || route.path.startsWith(it.path + '/')

onMounted(async () => {
  try {
    const rows = await listInstances()
    instTotal.value = rows.length
    enabledTotal.value = rows.filter(r => r.enabled).length
  } catch { /* viewer 无权限时静默 */ }
  // SSE 状态流替代轮询：engine 心跳 + 告警角标（断线自动重连）
  openStream<{ engine: { alive: boolean; hbAt: string | null; pid: number | null }; alertsFiring: number }>(
    '/api/v1/stream/status/',
    d => { eng.alive = d.engine.alive; eng.hbAt = d.engine.hbAt; eng.pid = d.engine.pid; eng.alertsFiring = d.alertsFiring },
  )
})

async function doLogout() {
  await store.logout()
  router.push('/login')
}
</script>
