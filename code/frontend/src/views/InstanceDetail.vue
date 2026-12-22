<template>
  <div v-if="d">
    <div class="pg-head">
      <div class="back-link" @click="$router.push('/instances')"><Icon name="arrow-left" />返回列表</div>
      <div class="page-head">
        <div>
          <div style="min-width: 0">
            <h1 class="page-title">{{ d.name }}
              <span class="pill" :class="'pill-' + statePill[d.state]"><span class="dot" />{{ stateText[d.state] ?? d.state }}</span>
              <span class="pill" :class="'pill-' + loginPill[d.loginState]"><span class="dot" />{{ loginText[d.loginState] ?? d.loginState }}</span>
            </h1>
            <p class="page-desc">{{ d.configName }}（v{{ d.configVersion }}） · {{ d.runMode === 'enhanced' ? '增强模式' : '原生模式' }}</p>
          </div>
        </div>
        <div class="page-actions">
          <button v-if="!d.enabled" class="btn btn-primary" @click="lifecycle('start')"><Icon name="play" />启动</button>
          <button v-else class="btn" @click="lifecycle('stop')"><Icon name="pause" />停止</button>
          <button v-if="d.runMode === 'enhanced'" class="btn" @click="reload"><Icon name="refresh" />热重载</button>
        </div>
      </div>
    </div>
    <div class="strip">
      <div><Icon name="radio" />节点 <b>{{ d.nodeName ?? '—' }}</b></div>
      <div><Icon name="package" />frpc <b>{{ d.binaryVersion ?? '未指定' }}</b></div>
      <div><Icon name="cpu" />PID <b>{{ d.pid ?? '—' }}</b></div>
      <div><Icon name="clock" />启动于 <b>{{ d.startedAt ?? '—' }}</b></div>
      <div><Icon name="rotate-cw" />重启 <b>{{ d.restartCount }}</b> 次</div>
      <div><Icon name="plug" />管理 API <b>{{ d.adminPort ?? '—' }}</b></div>
    </div>

    <div class="pg-body lay-1">
      <div class="notice" :class="d.lastErrorCode && d.state === 'ERROR' ? 'danger' : 'info'" v-if="d.lastErrorMsg">
        <Icon name="alert-circle" />
        <div><b>{{ d.lastErrorCode || '提示' }}</b><div>{{ d.lastErrorMsg }}</div></div>
      </div>

      <div class="tabs">
        <div v-for="t in tabs" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="switchTab(t.key)">
          {{ t.label }}<span v-if="t.count" class="cnt">{{ t.count }}</span>
        </div>
      </div>
      <div class="card"><div class="card-body" style="overflow: auto">
        <!-- 概览 -->
        <div v-if="tab === 'ov'">
          <table class="tbl">
            <thead><tr><th>隧道</th><th>类型</th><th>本地地址</th><th>公网地址</th><th>状态</th></tr></thead>
            <tbody>
              <tr v-for="t in st?.tunnels ?? []" :key="t.id">
                <td><b class="mono">{{ t.name }}</b><div class="sub muted mono">{{ t.fullName }}</div></td>
                <td><span class="tag tag-mono">{{ t.type.toUpperCase() }}</span></td>
                <td class="mono">{{ t.local }}</td>
                <td class="mono">{{ t.remote || '—' }}</td>
                <td><span class="pill" :class="'pill-' + tunPill[t.status]"><span class="dot" />{{ tunText[t.status] ?? t.status }}</span></td>
              </tr>
            </tbody>
          </table>
          <h4 style="margin: 16px 0 8px">最近事件</h4>
          <div class="tl">
            <div v-for="(e, i) in events.slice(0, 6)" :key="i" class="tl-item" :class="e.level === 'error' ? 'fail' : e.level === 'warn' ? 'warn' : 'info'">
              <div class="tl-time">{{ e.time }}</div>
              <div class="tl-body"><div class="tl-title">{{ e.msg }}</div></div>
            </div>
          </div>
        </div>

        <!-- 日志 -->
        <div v-else-if="tab === 'logs'">
          <div style="display: flex; gap: 10px; align-items: center; margin-bottom: 8px">
            <span class="cbx" :class="{ on: tail }" @click="tail = !tail"><Icon name="check" /></span>
            <span class="muted" style="font-size: 12.5px">实时尾随（每 3 秒刷新尾部 200 行）</span>
            <span class="muted" style="margin-left: auto; font-size: 12px">{{ logLines.length }} 行</span>
          </div>
          <pre class="codebox-body has-head" style="border-radius: 10px; max-height: 58vh">{{ logLines.join('\n') || '（暂无日志——实例运行后 frpc 输出会出现在这里）' }}</pre>
        </div>

        <!-- 配置 -->
        <div v-else-if="tab === 'cfg'">
          <div class="grid g-2">
            <div>
              <h4 style="margin: 0 0 8px">原始文件（已打码）</h4>
              <pre class="codebox-body" style="border-radius: 10px; max-height: 52vh">{{ raw }}</pre>
            </div>
            <div>
              <h4 style="margin: 0 0 8px">派生配置</h4>
              <pre class="codebox-body" style="border-radius: 10px; max-height: 52vh">{{ derText }}</pre>
            </div>
          </div>
        </div>

        <!-- 监控 -->
        <div v-else-if="tab === 'mon'">
          <p class="muted" style="font-size:12.5px;margin-top:0">engine 每 30 秒采样一次（最近 24 小时）。</p>
          <div v-for="(pts, key) in mon.series" :key="key" style="margin-bottom: 14px">
            <b class="mono" style="font-size: 12.5px">{{ metricLabel(key) }}</b>
            <svg viewBox="0 0 600 80" style="width:100%;height:80px;background:#f6f9fc;border-radius:8px" preserveAspectRatio="none">
              <polyline :points="sparkPath(pts, key)" fill="none" :stroke="metricColor(key)" stroke-width="2" />
            </svg>
            <span class="muted" style="font-size:11.5px">当前 {{ fmtVal(lastOf(pts), key) }} · 平均 {{ fmtVal(avgOf(pts), key) }}</span>
          </div>
          <p v-if="!Object.keys(mon.series || {}).length" class="muted">采样积累中——engine 每 30 秒采样，几分钟后出曲线。</p>
        </div>
        <table class="tbl" v-else>
          <thead><tr><th>时间</th><th>级别</th><th>类型</th><th>说明</th></tr></thead>
          <tbody>
            <tr v-for="(e, i) in events" :key="i">
              <td class="mono muted">{{ e.time }}</td>
              <td><span class="pill" :class="e.level === 'error' ? 'pill-red' : e.level === 'warn' ? 'pill-amber' : 'pill-blue'"><span class="dot" />{{ e.level.toUpperCase() }}</span></td>
              <td><span class="tag tag-mono">{{ e.kind }}</span></td>
              <td>{{ e.msg }}</td>
            </tr>
          </tbody>
        </table>
      </div></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import Icon from '@/components/Icon.vue'
import { derivedText, instanceDetailApi, instanceEvents, instanceLogs, instanceStatus, rawText, reloadInstance, startInstance, stopInstance } from '@/api/frp'
import { BizFail, request } from '@/utils/request'
import { notify } from '@/utils/toast'

const route = useRoute()
const id = route.params.id as string
const d = ref<Record<string, any> | null>(null)
const st = ref<Record<string, any> | null>(null)
const events = ref<{ time: string; level: string; kind: string; msg: string }[]>([])
const logLines = ref<string[]>([])
const raw = ref('')
const derText = ref('(无派生配置)')
const tab = ref('ov')
const tail = ref(true)
let pollTimer: number | undefined

const mon = ref<{ series: Record<string, { t: string; v: number }[]> }>({ series: {} })

type Pt = { t: string; v: number }
const METRIC_META: Record<string, { label: string; unit: string; max: number; color: string }> = {
  inst_up: { label: '实例进程可用性', unit: '%', max: 1, color: '#0284c7' },
  proc_cpu: { label: '进程 CPU', unit: '%', max: 100, color: '#8b5cf6' },
  proc_mem: { label: '进程内存', unit: 'MB', max: 512, color: '#14b8a6' },
}
const metricLabel = (k: string) => k.startsWith('tunnel:') ? `隧道在线 · ${k.slice(7)}` : (METRIC_META[k]?.label ?? k)
const metricColor = (k: string) => k.startsWith('tunnel:') ? '#14b8a6' : (METRIC_META[k]?.color ?? '#0284c7')

function scaleMax(key: string, pts: Pt[]) {
  const base = key.startsWith('tunnel:') ? 1 : (METRIC_META[key]?.max ?? 1)
  const peak = Math.max(...pts.map(p => p.v), 0)
  return Math.max(base, peak * 1.15)
}
function sparkPath(pts: Pt[], key: string) {
  if (!pts.length) return ''
  const w = 600, h = 70, max = scaleMax(key, pts)
  return pts.map((p, i) => `${((i / Math.max(1, pts.length - 1)) * w).toFixed(1)},${(h - (p.v / max) * h).toFixed(1)}`).join(' ')
}
const lastOf = (pts: Pt[]) => (pts.length ? pts[pts.length - 1].v : null)
function avgOf(pts: Pt[]) {
  return pts.length ? pts.reduce((a, p) => a + p.v, 0) / pts.length : null
}
function fmtVal(v: number | null, key: string) {
  if (v == null) return '—'
  const isRatio = key === 'inst_up' || key.startsWith('tunnel:')
  const shown = isRatio ? Math.round(v * 100) : Math.round(v * 10) / 10
  return `${shown}${METRIC_META[key]?.unit ?? (isRatio ? '%' : '')}`
}

const tabs = computed(() => [
  { key: 'ov', label: '概览', count: 0 },
  { key: 'logs', label: '日志', count: logLines.value.length || 0 },
  { key: 'cfg', label: '配置', count: 0 },
  { key: 'mon', label: '监控', count: 0 },
  { key: 'ev', label: '事件', count: events.value.length },
])
function switchTab(key: string) {
  tab.value = key
  if (key === 'logs') loadLogs()
  if (key === 'mon') loadMon()
}
async function loadMon() {
  const r = await request({ url: `instances/${id}/monitor/`, method: 'GET' }).catch(() => null)
  if (r) mon.value = r
}
const stateText: Record<string, string> = {
  RUNNING: '运行中', STARTING: '启动中', RECONNECTING: '重连中', STOPPED: '已停止',
  BACKOFF: '等待重启', CRASHED: '异常退出', ERROR: '启动失败', STOPPING: '停止中', UNKNOWN: '未知',
}
const statePill: Record<string, string> = {
  RUNNING: 'green', STARTING: 'blue', RECONNECTING: 'amber', BACKOFF: 'amber',
  CRASHED: 'red', ERROR: 'red', STOPPED: 'gray', STOPPING: 'blue', UNKNOWN: 'gray',
}
const loginText: Record<string, string> = { LOGGED_IN: '已登录', NOT_LOGGED_IN: '未登录', LOGIN_FAILED: '登录失败' }
const loginPill: Record<string, string> = { LOGGED_IN: 'green', NOT_LOGGED_IN: 'gray', LOGIN_FAILED: 'red' }
const tunText: Record<string, string> = { ONLINE: '在线', OFFLINE: '离线', START_ERROR: '启动被拒', CHECK_FAILED: '健康检查失败', DISABLED: '已停用', UNKNOWN: '未知' }
const tunPill: Record<string, string> = { ONLINE: 'green', OFFLINE: 'gray', START_ERROR: 'red', CHECK_FAILED: 'amber', DISABLED: 'gray', UNKNOWN: 'gray' }

async function loadAll() {
  d.value = await instanceDetailApi(id)
  st.value = await instanceStatus(id)
  events.value = await instanceEvents(id)
  if (d.value.configVersion) {
    raw.value = (await rawText(id, d.value.configVersion)).text
    const der = await derivedText(id, d.value.configVersion).catch(() => null)
    derText.value = der?.text ?? '（原生模式或未关联实例）'
  }
}

async function loadLogs() {
  const r = await instanceLogs(id)
  logLines.value = r.lines
}

async function lifecycle(action: 'start' | 'stop') {
  try {
    if (action === 'start') await startInstance(Number(id))
    else await stopInstance(Number(id))
    notify('info', '指令已下发', 'engine 对齐循环将按期望状态执行')
  } catch (err) {
    const bf = err as BizFail
    const detail = (bf.data as { detail?: string } | undefined)?.detail
    notify('warn', `期望状态已保存（${bf.msgCode}）`, detail ?? '')
  }
  await loadAll()
}

async function reload() {
  const r = await reloadInstance(id).catch((e: BizFail) => {
    notify('warn', `热重载未执行（${e.msgCode}）`, String((e.data as { detail?: string })?.detail ?? ''))
    return null
  })
  if (r) { notify('success', '热重载完成', `${r.tunnels} 条隧道已重载，登录未中断`); await loadAll() }
}

onMounted(async () => {
  await loadAll()
  await loadLogs()
  pollTimer = window.setInterval(async () => {
    if (tab.value === 'logs' && tail.value) await loadLogs()
  }, 3000)
})
onUnmounted(() => window.clearInterval(pollTimer))
</script>

<style scoped>
.codebox-body {
  background: #0d1522;
  color: #cdd8ea;
  padding: 12px 14px;
  font-family: ui-monospace, monospace;
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  margin: 0;
}
.tl-item { display: flex; gap: 10px; padding: 6px 0; border-bottom: 1px dashed var(--border); }
.tl-time { font-family: monospace; font-size: 12px; color: var(--t3); }
.tl-title { font-size: 12.5px; }
.link { color: var(--p-strong); }
.mono { font-family: ui-monospace, monospace; font-size: 12.5px; }
</style>
