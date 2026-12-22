<template>
  <div class="pg-head">
    <div class="page-head">
      <div>
        <div style="min-width: 0">
          <h1 class="page-title">隧道</h1>
          <p class="page-desc">跨实例查看每一条隧道：对外地址是什么、现在通不通。隧道名称均来自配置文件，逐字符未改。</p>
        </div>
      </div>
      <div class="page-actions">
        <button class="btn" @click="load"><Icon name="refresh" />刷新</button>
      </div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <section class="card list-card">
      <div class="tabs">
        <div v-for="t in tabsDef" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="tab = t.key">
          {{ t.label }}<span class="cnt" :class="{ danger: t.key === 'BAD' }">{{ count(t.key) }}</span>
        </div>
      </div>
      <div class="toolbar bordered">
        <div class="input w-md"><Icon name="search" /><input v-model="q" placeholder="搜索隧道名、地址、域名…" /></div>
        <select v-model="type" class="fselect" style="width: 120px; height: 34px">
          <option value="">全部类型</option>
          <option v-for="t in types" :key="t" :value="t">{{ t.toUpperCase() }}</option>
        </select>
        <select v-model="status" class="fselect" style="width: 120px; height: 34px">
          <option value="">全部状态</option>
          <option v-for="(v, k) in statusText" :key="k" :value="k">{{ v }}</option>
        </select>
        <span style="margin-left: auto" class="muted">{{ filtered.length }} 条</span>
      </div>
      <div class="list-scroll">
        <div v-if="!filtered.length" class="tbl-empty"><Icon name="inbox" /><div>没有符合条件的隧道。</div></div>
        <div v-else class="tbl-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>隧道</th><th>类型</th><th class="col-lg">所属实例</th><th class="col-lg">节点</th>
                <th>本地地址</th><th>公网地址</th><th>状态</th><th>公网入口</th><th style="width: 170px">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="t in paged" :key="t.id" class="clickable" @click="openDrawer(t)">
                <td><b class="mono">{{ t.name }}</b><div class="sub muted mono">{{ t.fullName }}</div></td>
                <td><span class="tag tag-mono">{{ t.type.toUpperCase() }}</span></td>
                <td class="col-lg">
                  <span class="pill" :class="'pill-' + instPill[t.instanceState]"><span class="dot" />{{ t.instanceName }}</span>
                </td>
                <td class="col-lg">{{ t.nodeName }}</td>
                <td class="mono">{{ t.local }} <span class="cp" title="复制" @click.stop="copy(t.local)"><Icon name="copy" /></span></td>
                <td class="mono ellipsis" style="max-width: 200px" :title="t.remote">{{ t.remote || '—' }}
                  <span v-if="t.remote" class="cp" title="复制" @click.stop="copy(t.remote)"><Icon name="copy" /></span></td>
                <td><span class="pill" :class="'pill-' + tunPill[t.status]"><span class="dot" />{{ statusText[t.status] ?? t.status }}</span></td>
                <td><span class="pill" :class="pubPill(t)"><span class="dot" />{{ pubText(t) }}</span></td>
                <td>
                  <div class="actions">
                    <button class="btn btn-xs btn-ghost" @click.stop="probe(t)"><Icon name="signal" />探测</button>
                    <button class="btn btn-xs btn-ghost" @click.stop="openDrawer(t)"><Icon name="eye" />详情</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div v-if="pages > 1" class="pager">
        <span>共 {{ filtered.length }} 条 · 每页 {{ size }} 条</span><span class="spacer" />
        <button class="pg" :class="{ dis: page === 1 }" @click="page--"><Icon name="chevron-left" /></button>
        <button v-for="n in pages" :key="n" class="pg" :class="{ active: n === page }" @click="page = n">{{ n }}</button>
        <button class="pg" :class="{ dis: page === pages }" @click="page++"><Icon name="chevron-right" /></button>
      </div>
    </section>
  </div>

  <!-- 隧道详情抽屉 -->
  <div v-if="drawer" class="overlay" @click="drawer = null" />
  <aside v-if="drawer" class="drawer" style="width: 520px">
    <div class="drawer-head">
      <div style="flex: 1; min-width: 0">
        <div class="drawer-title mono">{{ drawer.name }}</div>
        <div class="drawer-sub">{{ drawer.fullName }} · {{ drawer.type.toUpperCase() }} · {{ statusText[drawer.status] ?? drawer.status }}</div>
      </div>
      <button class="x-btn" @click="drawer = null"><Icon name="x" /></button>
    </div>
    <div class="drawer-body">
      <div class="notice" :class="drawer.status === 'ONLINE' ? 'success' : drawer.status === 'UNKNOWN' ? 'info' : 'warn'">
        <Icon :name="drawer.status === 'ONLINE' ? 'check-circle' : drawer.status === 'UNKNOWN' ? 'info' : 'alert-triangle'" />
        <div><b>{{ statusText[drawer.status] ?? drawer.status }}</b><div v-if="drawer.statusErr">{{ drawer.statusErr }}</div>
          <div v-if="drawer.health && drawer.health.checkedAt">最近探测 {{ drawer.health.checkedAt }} ·
            本地 {{ fmtProbe(drawer.health.localPortOpen) }} · 节点 {{ fmtProbe(drawer.health.nodeUp) }}</div>
          <div v-if="drawer.health && drawer.health.publicCheckedAt">公网入口 {{ fmtProbe(drawer.health.publicOk) }} · {{ drawer.health.publicCheckedAt }}（engine 每 60 秒巡检）</div></div>
      </div>
      <div class="kv">
        <div class="kv-item"><span>所属实例</span><b><a href="javascript:;" class="link" @click="$router.push(`/instances/${drawer.instanceId}`)">{{ drawer.instanceName }}</a></b></div>
        <div class="kv-item"><span>节点</span><b>{{ drawer.nodeName }}</b></div>
        <div class="kv-item"><span>本地地址</span><b class="mono">{{ drawer.local }}</b></div>
        <div class="kv-item"><span>公网地址</span><b class="mono">{{ drawer.remote || '—' }}</b></div>
        <div class="kv-item" v-if="drawer.domains.length"><span>域名</span><b class="mono">{{ drawer.domains.join(' · ') }}</b></div>
        <div class="kv-item" v-if="drawer.subdomain"><span>subdomain</span><b class="mono">{{ drawer.subdomain }}</b></div>
        <div class="kv-item"><span>配置启用</span><b>{{ drawer.enabled ? '是' : '否' }}</b></div>
      </div>
      <div style="display: flex; gap: 8px; margin-top: 14px">
        <button class="btn" @click="probe(drawer, true)"><Icon name="signal" />立即探测</button>
        <button class="btn" v-if="drawer.remote" @click="copy(drawer.remote)"><Icon name="copy" />复制地址</button>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import Icon from '@/components/Icon.vue'
import { listTunnels, probeTunnel, type TunnelRow } from '@/api/frp'
import { notify } from '@/utils/toast'

const rows = ref<TunnelRow[]>([])
const tab = ref('ALL')
const q = ref('')
const type = ref('')
const status = ref('')
const page = ref(1)
const size = 15
const drawer = ref<TunnelRow | null>(null)
const types = ['tcp', 'udp', 'http', 'https', 'tcpmux', 'stcp', 'sudp', 'xtcp']

const tabsDef = [
  { key: 'ALL', label: '全部' }, { key: 'ONLINE', label: '在线' },
  { key: 'BAD', label: '异常' }, { key: 'OFF', label: '未知或停用' },
]
const statusText: Record<string, string> = {
  ONLINE: '在线', OFFLINE: '离线', START_ERROR: '启动被拒', CHECK_FAILED: '健康检查失败',
  DISABLED: '已停用', UNKNOWN: '未知',
}
const tunPill: Record<string, string> = {
  ONLINE: 'green', OFFLINE: 'gray', START_ERROR: 'red', CHECK_FAILED: 'amber', DISABLED: 'gray', UNKNOWN: 'gray',
}
const instPill: Record<string, string> = { RUNNING: 'green', STARTING: 'blue', RECONNECTING: 'amber', ERROR: 'red', STOPPED: 'gray' }

const filtered = computed(() => rows.value.filter(t =>
  (tab.value === 'ALL' && true) ||
  (tab.value === 'ONLINE' && t.status === 'ONLINE') ||
  (tab.value === 'BAD' && ['START_ERROR', 'CHECK_FAILED', 'OFFLINE'].includes(t.status)) ||
  (tab.value === 'OFF' && ['UNKNOWN', 'DISABLED'].includes(t.status))) .filter(t =>
  (!type.value || t.type === type.value) &&
  (!status.value || t.status === status.value) &&
  (!q.value || (t.name + t.fullName + (t.remote ?? '')).toLowerCase().includes(q.value.toLowerCase()))))
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / size)))
const paged = computed(() => filtered.value.slice((page.value - 1) * size, page.value * size))
const count = (key: string) => key === 'ALL' ? rows.value.length
  : key === 'ONLINE' ? rows.value.filter(r => r.status === 'ONLINE').length
  : key === 'BAD' ? rows.value.filter(r => ['START_ERROR', 'CHECK_FAILED', 'OFFLINE'].includes(r.status)).length
  : rows.value.filter(r => ['UNKNOWN', 'DISABLED'].includes(r.status)).length

function copy(text: string) {
  navigator.clipboard?.writeText(text).catch(() => undefined)
  notify('success', '已复制', text)
}

const fmtProbe = (v: unknown) => v === true ? '通' : v === false ? '不通' : '未探测'
const pubText = (t: TunnelRow) => t.health?.publicOk === undefined || t.health?.publicOk === null ? '未测' : t.health.publicOk ? '可达' : '不可达'
const pubPill = (t: TunnelRow) => t.health?.publicOk === true ? 'pill-green' : t.health?.publicOk === false ? 'pill-red' : 'pill-gray'

async function probe(t: TunnelRow) {
  const r = await probeTunnel(t.id).catch(() => null)
  if (!r) { notify('error', '探测失败'); return }
  t.health = { checkedAt: r.checkedAt, localPortOpen: r.localPortOpen, nodeUp: r.nodeUp }
  notify('info', '探测完成',
    `本地服务 ${fmtProbe(r.localPortOpen)} · frps 节点 ${fmtProbe(r.nodeUp)}（${r.checkedAt}）`)
}

function openDrawer(t: TunnelRow) { drawer.value = t }

async function load() { rows.value = await listTunnels() }
onMounted(load)
</script>

