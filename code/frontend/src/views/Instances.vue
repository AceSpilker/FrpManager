<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">实例</h1>
        <p class="page-desc">一个实例就是一个 frpc 进程，对应一份配置文件。隧道名称来自配置文件，逐字符未改。</p></div></div>
      <div class="page-actions">
        <button class="btn" @click="load"><Icon name="refresh" />刷新</button>
        <button class="btn btn-primary" @click="$router.push('/import')"><Icon name="upload" />导入配置</button>
      </div>
    </div>
    <div class="strip">
      <div><Icon name="box" />实例 <b>{{ rows.length }}</b></div>
      <div><Icon name="activity" />期望保持运行 <b>{{ rows.filter(r => r.enabled).length }}</b></div>
      <div><Icon name="route" />隧道在线 <b>{{ rows.reduce((a, r) => a + r.tunnelsOnline, 0) }}</b> / {{ rows.reduce((a, r) => a + r.tunnelsTotal, 0) }}</div>
      <div><Icon name="package" />默认程序 <b>{{ defVersion }}</b></div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <section class="card list-card">
      <div class="tabs">
        <div v-for="t in tabsDef" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="tab = t.key">
          {{ t.label }}<span class="cnt" :class="{ danger: t.key === 'TROUBLE' }">{{ count(t.key) }}</span>
        </div>
      </div>
      <div class="toolbar bordered">
        <div class="input w-md"><Icon name="search" /><input v-model="q" placeholder="搜索实例名…" /></div>
        <span style="margin-left:auto" class="muted">{{ filtered.length }} 个</span>
      </div>
      <div class="list-scroll">
        <div v-if="!filtered.length" class="tbl-empty"><Icon name="inbox" /><div>没有符合条件的实例。点右上角「导入配置」添加第一份配置文件。</div></div>
        <div v-else class="tbl-wrap"><table class="tbl">
          <thead><tr><th>实例</th><th>状态</th><th class="col-lg">期望</th><th>隧道</th><th class="col-lg">节点</th>
            <th class="col-lg">frpc · 模式</th><th style="width:170px">操作</th></tr></thead>
          <tbody>
            <tr v-for="r in paged" :key="r.id">
              <td><b>{{ r.name }}</b><div class="sub muted mono">{{ r.configName }}</div></td>
              <td><span class="pill" :class="'pill-' + statePill[r.state]"><span class="dot" />{{ stateText[r.state] || r.state }}</span></td>
              <td class="col-lg">{{ r.enabled ? '保持运行' : '—' }}</td>
              <td><span class="num">{{ r.tunnelsOnline }} / {{ r.tunnelsTotal }}</span></td>
              <td class="col-lg">{{ r.nodeName ?? '—' }}</td>
              <td class="col-lg">
                <span class="tag" :class="r.runMode === 'enhanced' ? 'tag-cyan' : 'tag-violet'">{{ r.runMode === 'enhanced' ? '增强模式' : '原生模式' }}</span>
                <div class="sub muted">{{ r.binaryVersion ?? '未指定程序' }}</div></td>
              <td><div class="actions">
                <button v-if="!r.enabled" class="btn btn-xs btn-soft" @click="lifecycle(r, 'start')"><Icon name="play" />启动</button>
                <button v-else class="btn btn-xs btn-ghost" @click="lifecycle(r, 'stop')"><Icon name="pause" />停止</button>
                <button class="btn btn-xs btn-ghost" @click="$router.push(`/configs`)">配置</button>
              </div></td>
            </tr>
          </tbody>
        </table></div>
      </div>
      <div v-if="pages > 1" class="pager">
        <span>共 {{ filtered.length }} 条 · 每页 {{ size }} 条</span><span class="spacer" />
        <button class="pg" :class="{ dis: page === 1 }" @click="page--"><Icon name="chevron-left" /></button>
        <button v-for="n in pages" :key="n" class="pg" :class="{ active: n === page }" @click="page = n">{{ n }}</button>
        <button class="pg" :class="{ dis: page === pages }" @click="page++"><Icon name="chevron-right" /></button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import Icon from '@/components/Icon.vue'
import { listInstances, startInstance, stopInstance, type InstanceRow } from '@/api/frp'
import { notify } from '@/utils/toast'
import { BizFail } from '@/utils/request'

const rows = ref<InstanceRow[]>([])
const tab = ref('ALL')
const q = ref('')
const page = ref(1)
const size = 10
const defVersion = ref('v0.72.1')   // 默认程序（binaries API 在 M1 由程序页维护）
const tabsDef = [
  { key: 'ALL', label: '全部' }, { key: 'TROUBLE', label: '需要处理' },
  { key: 'RUN', label: '运行中' }, { key: 'STOP', label: '未运行' },
]
const stateText: Record<string, string> = {
  RUNNING: '运行中', STARTING: '启动中', RECONNECTING: '重连中', STOPPED: '已停止',
  BACKOFF: '等待重启', CRASHED: '异常退出', ERROR: '启动失败', STOPPING: '停止中', UNKNOWN: '未知',
}
const statePill: Record<string, string> = {
  RUNNING: 'green', STARTING: 'blue', RECONNECTING: 'amber', BACKOFF: 'amber',
  CRASHED: 'red', ERROR: 'red', STOPPED: 'gray', STOPPING: 'blue', UNKNOWN: 'gray',
}

const isRun = (r: InstanceRow) => r.state === 'RUNNING' || r.state === 'RECONNECTING'
const filtered = computed(() => rows.value.filter(r =>
  (tab.value === 'ALL' && true) ||
  (tab.value === 'TROUBLE' && (r.state !== 'RUNNING' && r.state !== 'STOPPED')) ||
  (tab.value === 'RUN' && isRun(r)) ||
  (tab.value === 'STOP' && !isRun(r))) .filter(r => !q.value || r.name.toLowerCase().includes(q.value.toLowerCase())))
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / size)))
const paged = computed(() => filtered.value.slice((page.value - 1) * size, page.value * size))
const count = (key: string) => key === 'ALL' ? rows.value.length
  : key === 'RUN' ? rows.value.filter(isRun).length
  : key === 'STOP' ? rows.value.filter(r => !isRun(r)).length
  : rows.value.filter(r => !isRun(r) && r.state !== 'STOPPED').length

async function lifecycle(r: InstanceRow, action: 'start' | 'stop') {
  try {
    if (action === 'start') await startInstance(r.id)
    else await stopInstance(r.id)
  } catch (err) {
    const bf = err as BizFail
    const detail = (bf.data as { detail?: string } | undefined)?.detail
    if (bf.msgCode === 'FRP.ENGINE_OFFLINE') notify('warn', `期望状态已保存：${detail ?? 'engine 离线'}`)
    else notify('error', `操作失败（${bf.msgCode}）`)
  }
  await load()
}

async function load() { rows.value = await listInstances() }
let timer: number | undefined
onMounted(() => { load(); timer = window.setInterval(load, 5000) })
onUnmounted(() => window.clearInterval(timer))
</script>
