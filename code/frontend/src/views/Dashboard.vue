<template>
  <div>
    <!-- Hero -->
    <div class="hero">
      <div class="hero-main">
        <div class="hero-eyebrow">总览 · {{ today }} · 数据截至 {{ nowHM }}</div>
        <div class="hero-title">
          {{ trouble ? trouble + ' 个实例需要处理' : '全部实例运行正常' }}
          <span class="pill" style="background:rgba(255,209,102,.22);color:#fff3c4"><span class="dot" style="background:#ffd166" />{{ openAlerts }} 项告警待处理</span>
        </div>
        <div class="hero-sub">{{ ov?.instances.total ?? 0 }} 个 frpc 实例 · {{ ov?.tunnels.total ?? 0 }} 条隧道 · {{ ov?.nodes.total ?? 0 }} 个节点 ·
          engine {{ eng.alive ? '心跳 ' + (eng.hbAt ?? '') : '离线' }} · 隧道名逐字符不变</div>
      </div>
      <div class="hero-metrics">
        <div class="hm" @click="$router.push('/instances')"><b>{{ running }}<span style="font-size:14px;opacity:.75">/{{ ov?.instances.total ?? 0 }}</span></b><span>实例运行</span></div>
        <div class="hm" @click="$router.push('/tunnels')"><b>{{ ov?.tunnels.online ?? 0 }}<span style="font-size:14px;opacity:.75">/{{ ov?.tunnels.total ?? 0 }}</span></b><span>隧道在线</span></div>
        <div class="hm" @click="$router.push('/nodes')"><b>{{ ov?.nodes.reachable ?? 0 }}<span style="font-size:14px;opacity:.75">/{{ ov?.nodes.total ?? 0 }}</span></b><span>节点可达</span></div>
        <div class="hm" @click="$router.push('/alerts')"><b>{{ firing }}</b><span>未确认告警</span></div>
      </div>
      <div class="hero-right">
        <div style="text-align:center">
          <div class="ring-wrap" style="width:96px;height:96px">
            <svg viewBox="0 0 96 96">
              <circle cx="48" cy="48" r="43" fill="none" stroke="rgba(255,255,255,.22)" stroke-width="10" />
              <circle cx="48" cy="48" r="43" fill="none" stroke="#a5f3fc" stroke-width="10" stroke-linecap="round"
                      :stroke-dasharray="ringDash" />
            </svg>
            <div class="ring-center"><b>{{ uptime }}%</b><span>24h 可用性</span></div>
          </div>
        </div>
        <div class="hero-btns">
          <button class="btn btn-white" @click="$router.push('/import')"><Icon name="upload" />导入配置</button>
          <button class="btn btn-glass" @click="$router.push('/alerts')"><Icon name="alert-triangle" />查看告警</button>
        </div>
      </div>
    </div>

    <!-- 指标卡 -->
    <div class="stats four">
      <div class="stat" @click="$router.push('/instances')">
        <div class="stat-top"><span class="stat-ico g-blue"><Icon name="box" /></span><span class="stat-label">frpc 实例</span></div>
        <div class="stat-val">{{ ov?.instances.total ?? 0 }}<small>个</small></div>
        <div class="stat-foot">运行 <b style="color:var(--green-text)">{{ running }}</b> · 需处理 <b style="color:var(--red-text)">{{ trouble }}</b></div>
        <svg class="stat-spark" viewBox="0 0 88 32"><path :d="areaPath(instSpark)" fill="#0284c722" /><path :d="linePath(instSpark)" fill="none" stroke="#0284c7" stroke-width="1.8" /></svg>
      </div>
      <div class="stat" @click="$router.push('/tunnels')">
        <div class="stat-top"><span class="stat-ico g-cyan"><Icon name="route" /></span><span class="stat-label">隧道</span></div>
        <div class="stat-val">{{ ov?.tunnels.total ?? 0 }}<small>条</small></div>
        <div class="stat-foot">在线 <b style="color:var(--green-text)">{{ ov?.tunnels.online ?? 0 }}</b> · 异常 <b style="color:var(--red-text)">{{ ov?.tunnels.bad ?? 0 }}</b></div>
        <svg class="stat-spark" viewBox="0 0 88 32"><path :d="areaPath(tunSpark)" fill="#06b6d422" /><path :d="linePath(tunSpark)" fill="none" stroke="#06b6d4" stroke-width="1.8" /></svg>
      </div>
      <div class="stat" @click="$router.push('/nodes')">
        <div class="stat-top"><span class="stat-ico g-violet"><Icon name="radio" /></span><span class="stat-label">frps 节点</span></div>
        <div class="stat-val">{{ ov?.nodes.total ?? 0 }}<small>个</small></div>
        <div class="stat-foot">可达 <b style="color:var(--green-text)">{{ ov?.nodes.reachable ?? 0 }}</b> · 自建 {{ selfHosted }} · 服务商 {{ providerCount }}</div>
        <svg class="stat-spark" viewBox="0 0 88 32"><path :d="areaPath(upSpark)" fill="#8b5cf622" /><path :d="linePath(upSpark)" fill="none" stroke="#8b5cf6" stroke-width="1.8" /></svg>
      </div>
      <div class="stat" @click="$router.push('/alerts')">
        <div class="stat-top"><span class="stat-ico g-amber"><Icon name="bell" /></span><span class="stat-label">告警</span></div>
        <div class="stat-val">{{ openAlerts }}<small>条</small></div>
        <div class="stat-foot">未确认 <b style="color:var(--red-text)">{{ firing }}</b> · 已恢复 {{ resolved }}</div>
        <svg class="stat-spark" viewBox="0 0 88 32"><path :d="areaPath(upSpark)" fill="#f5a52422" /><path :d="linePath(upSpark)" fill="none" stroke="#f5a524" stroke-width="1.8" /></svg>
      </div>
    </div>

    <!-- 可用性曲线 + 链路拓扑 -->
    <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1.18fr);min-height:0">
      <section class="card">
        <div class="card-head"><div style="min-width:0"><h3 class="card-title"><Icon name="activity" />可用性 · 最近 24 小时</h3>
          <div class="card-sub">engine 每 30 秒采样一次实例进程与隧道状态</div></div></div>
        <div class="card-body">
          <div class="chips" style="gap:14px;font-size:12px;color:var(--t2)">
            <span style="display:inline-flex;align-items:center;gap:6px"><i style="width:10px;height:10px;border-radius:3px;background:#0284c7" />实例进程</span>
            <span style="display:inline-flex;align-items:center;gap:6px"><i style="width:10px;height:10px;border-radius:3px;background:#14b8a6" />隧道在线</span>
          </div>
          <svg viewBox="0 0 600 180" style="width:100%;height:180px" preserveAspectRatio="none">
            <line v-for="g in 4" :key="g" x1="0" :y1="g * 36" x2="600" :y2="g * 36" stroke="var(--border)" stroke-width="1" />
            <path :d="areaPath(inst24, 170)" fill="#0284c71a" />
            <path :d="linePath(inst24, 170)" fill="none" stroke="#0284c7" stroke-width="2" />
            <path :d="areaPath(tun24, 170)" fill="#14b8a614" />
            <path :d="linePath(tun24, 170)" fill="none" stroke="#14b8a6" stroke-width="2" />
          </svg>
          <div class="muted" style="font-size:12px;margin-top:4px"><Icon name="info" /> 采样来自本机 engine；CPU / 内存曲线在 M2 后半接入 psutil 后展示</div>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><div style="min-width:0"><h3 class="card-title"><Icon name="git-branch" />链路拓扑</h3></div>
          <span class="card-link" @click="$router.push('/tunnels')">全部隧道<Icon name="chevron-right" /></span></div>
        <div class="card-body">
          <div class="topo">
            <div class="topo-head"><span>本地服务</span><span /><span>frpc 实例</span><span /><span>frps 节点</span><span /><span>公网入口</span></div>
            <div v-for="t in topoRows" :key="t.id" class="topo-row">
              <div class="topo-node"><span class="topo-dot" :class="t.localCls" /><div><b>{{ t.name }}</b><span>{{ t.local }}</span></div></div>
              <span class="topo-link" :class="t.localCls" />
              <div class="topo-node" @click="$router.push('/instances/' + t.instanceId)">
                <span class="topo-dot" :class="t.instCls" /><div><b>{{ t.instanceName }}</b><span>{{ instStateText[t.instanceState ?? ''] ?? t.instanceState }}</span></div></div>
              <span class="topo-link" :class="t.nodeCls" />
              <div class="topo-node" @click="$router.push('/nodes')"><span class="topo-dot" :class="t.nodeCls" /><div><b>{{ t.nodeName }}</b><span>{{ t.nodeHost }}</span></div></div>
              <span class="topo-link" :class="t.remCls" />
              <div class="topo-node"><span class="topo-dot" :class="t.remCls" /><div><b>{{ t.remote.replace(/^https?:\/\//, '') }}</b><span>{{ tunStateText[t.status] ?? t.status }}</span></div></div>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- 待处理告警 + 最近事件 + 运行环境 -->
    <div class="grid" style="grid-template-columns:minmax(0,1.1fr) minmax(0,1.25fr) minmax(0,.9fr);min-height:0;margin-top:14px">
      <section class="card">
        <div class="card-head"><div style="min-width:0"><h3 class="card-title"><Icon name="bell" />待处理告警</h3></div>
          <span class="card-link" @click="$router.push('/alerts')">告警中心<Icon name="chevron-right" /></span></div>
        <div class="card-body">
          <div v-for="a in openEvents" :key="a.id" style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--border)">
            <span class="ticon" :class="a.severity === 'critical' ? 'bg-red' : 'bg-amber'" style="width:30px;height:30px;border-radius:9px"><Icon name="alert-triangle" /></span>
            <div style="flex:1;min-width:0">
              <div class="ellipsis" style="font-weight:650;font-size:13px">{{ a.title }} · {{ a.target }}</div>
              <div class="muted" style="font-size:11.5px;margin-top:1px">{{ a.since }} 起 · 已通知 {{ a.notify }} 次</div>
            </div>
            <button v-if="a.state === 'firing'" class="btn btn-xs" @click="ack(a)">确认</button>
            <span v-else class="pill pill-amber"><span class="dot" />已确认</span>
          </div>
          <div style="padding-top:10px"><a class="link" href="#/alerts" style="font-size:12.5px;font-weight:600">查看全部 {{ openAlerts }} 项<Icon name="arrow-right" /></a></div>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><div style="min-width:0"><h3 class="card-title"><Icon name="history" />最近事件</h3></div>
          <span class="card-link" @click="$router.push('/logs')">日志中心<Icon name="chevron-right" /></span></div>
        <div class="card-body">
          <div class="tl">
            <div v-for="(e, i) in evs.slice(0, 8)" :key="i" class="tl-item" :class="e.level === 'error' ? 'fail' : e.level === 'warn' ? 'warn' : e.code === 'LOGIN_OK' ? 'ok' : 'info'">
              <div class="tl-time">{{ e.time }}</div>
              <div class="tl-body">
                <div class="tl-title"><span class="tag tag-mono" style="background:var(--surface-3);color:var(--t2)">{{ e.instance }}</span> {{ e.msg }}</div>
                <div class="tl-desc"><span class="mono">{{ e.code }}</span> · {{ kindText[e.kind] ?? e.kind }}</div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><div style="min-width:0"><h3 class="card-title"><Icon name="shield-check" />运行环境</h3></div>
          <span class="card-link" @click="$router.push('/settings')">系统设置<Icon name="chevron-right" /></span></div>
        <div class="card-body">
          <div style="display:grid;gap:8px">
            <div class="lamp" :class="eng.alive ? 'ok' : 'err'"><span class="lamp-dot" /><div><b>frp-engine 守护进程</b><span>{{ eng.alive ? '心跳正常 · ' + (eng.hbAt ?? '') : '心跳超时，实例指令将按期望状态暂存' }}</span></div></div>
            <div class="lamp warn"><span class="lamp-dot" /><div><b>基座 Prism · 心跳</b><span>未登记 app_secret，M0 验收待基座接入</span></div></div>
            <div v-if="frpcUpdate" class="lamp warn"><span class="lamp-dot" /><div><b>frpc 新版本 v{{ frpcUpdate.version }} 可用</b><span>发布于 {{ frpcUpdate.publishedAt }} · 程序库可下载，不自动升级</span></div></div>
          </div>
          <div class="kv" style="grid-template-columns:minmax(0,1fr);margin-top:12px">
            <div class="kv-item"><span>登录互通</span><b>{{ store.info?.viaPrism ? '已开通' : '未接入' }}</b></div>
            <div class="kv-item"><span>frpc 程序</span><b>{{ ov?.frpcDefault ? 'v' + ov.frpcDefault + ' 默认' : '—' }}</b></div>
            <div class="kv-item"><span>配置漂移</span><b class="num">{{ ov?.driftConfigs ?? 0 }} 份</b></div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import Icon from '@/components/Icon.vue'
import { ackAlert, alertEvents, listNodes, listTunnels, monitorOverview, monitorSeries, type Overview, type TunnelRow, type EngineStatus, type EventRow, type AlertEventRow, type NodeRow } from '@/api/frp'
import { openStream } from '@/utils/stream'
import { notify } from '@/utils/toast'
import { useUserStore } from '@/stores/user'

const store = useUserStore()
const ov = ref<Overview | null>(null)
const eng = ref<EngineStatus>({ alive: false, hbAt: null, pid: null, alertsFiring: 0 })
const evs = ref<EventRow[]>([])
const alerts = ref<AlertEventRow[]>([])
const tunnels = ref<TunnelRow[]>([])
const nodes = ref<NodeRow[]>([])
const inst24 = ref<{ t: string; v: number }[]>([])
const tun24 = ref<{ t: string; v: number }[]>([])
let timer: number | undefined

const kindText: Record<string, string> = { lifecycle: '生命周期', login: '登录', proxy: '隧道', config: '配置', alert: '告警', system: '系统' }
const instStateText: Record<string, string> = { RUNNING: '运行中', STARTING: '启动中', RECONNECTING: '重连中', STOPPED: '已停止', ERROR: '启动失败', BACKOFF: '等待重启', CRASHED: '异常退出' }
const tunStateText: Record<string, string> = { ONLINE: '在线', OFFLINE: '离线', START_ERROR: '启动被拒', CHECK_FAILED: '健康检查失败', DISABLED: '已停用', UNKNOWN: '未知' }

const now = new Date()
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} 周${'日一二三四五六'[now.getDay()]}`
const nowHM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

const running = computed(() => ov.value?.instances.running ?? 0)
const trouble = computed(() => ov.value?.instances.trouble ?? 0)
const firing = computed(() => alerts.value.filter(a => a.state === 'firing').length)
const resolved = computed(() => alerts.value.filter(a => a.state === 'resolved').length)
const openAlerts = computed(() => alerts.value.filter(a => a.state !== 'resolved').length)
const openEvents = computed(() => alerts.value.filter(a => a.state !== 'resolved').slice(0, 5))
const selfHosted = computed(() => nodes.value.filter(n => n.providerType === 'self').length)
const providerCount = computed(() => nodes.value.filter(n => n.providerType !== 'self').length)
const frpcUpdate = computed(() => (ov.value?.frpcLatest && ov.value.frpcDefault && ov.value.frpcLatest.version !== ov.value.frpcDefault) ? ov.value.frpcLatest : null)
const uptime = computed(() => {
  const pts = inst24.value
  if (!pts.length) return '—'
  return Math.round((pts.reduce((a, p) => a + p.v, 0) / pts.length) * 100)
})
const CIRC = (2 * Math.PI * 43).toFixed(2)
const ringDash = computed(() => `${(Number(CIRC) * (uptime.value === '—' ? 0 : Number(uptime.value)) / 100).toFixed(2)} ${CIRC}`)

function norm(pts: { t: string; v: number }[]) {
  if (!pts.length) return []
  const step = Math.max(1, Math.floor(pts.length / 40))
  const out: { t: string; v: number }[] = []
  for (let i = 0; i < pts.length; i += step) {
    const seg = pts.slice(i, i + step)
    out.push({ t: seg[0].t, v: seg.reduce((a, p) => a + p.v, 0) / seg.length })
  }
  return out
}
const instSpark = computed(() => norm(inst24.value))
const tunSpark = computed(() => norm(tun24.value))
const upSpark = computed(() => (nodes.value[0]?.series ?? []).map(p => (p.ok ? Math.min(1, (p.ms || 40) / 40) : 0.1)))

function linePath(pts: { v: number }[], h = 26) {
  if (pts.length < 2) return ''
  const W = 600, H = h, top = 4
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${((i / (pts.length - 1)) * W).toFixed(1)},${(top + (1 - Math.max(0, Math.min(1, p.v))) * (H - top)).toFixed(1)}`).join(' ')
}
function areaPath(pts: { v: number }[], h = 26) {
  const lp = linePath(pts, h)
  return lp ? `${lp}L600 ${h + 4}L0 ${h + 4}Z` : ''
}

const topoRows = computed(() => tunnels.value.slice(0, 6).map(t => {
  const n = nodes.value.find(x => x.name === t.nodeName)
  const localCls = t.status === 'ONLINE' ? 'ok' : t.status === 'DISABLED' ? '' : 'warn'
  const instCls = t.instanceState === 'RUNNING' ? 'ok' : t.instanceState === 'RECONNECTING' || t.instanceState === 'STARTING' ? 'warn' : t.instanceState === 'STOPPED' ? '' : 'err'
  const nodeCls = n?.status === 'reachable' ? 'ok' : 'err'
  const remCls = t.status === 'ONLINE' ? 'ok' : t.status === 'DISABLED' ? '' : 'err'
  return { ...t, localCls, instCls, nodeCls, remCls, nodeHost: n ? n.host : '' }
}))

async function ack(a: AlertEventRow) {
  await ackAlert(a.id)
  notify('success', '已确认告警', '仍会按最小通知间隔继续提醒，直到恢复')
  alerts.value = await alertEvents()
}

async function load() {
  // 引擎状态 / 事件流 / 告警数走 SSE 推送（onStream）；这里只拉统计与拓扑（30s 轮询已足够）
  const [o, al, tn, nd] = await Promise.all([
    monitorOverview(), alertEvents(), listTunnels(), listNodes(),
  ])
  ov.value = o; alerts.value = al; tunnels.value = tn; nodes.value = nd
  const [i24, t24] = await Promise.all([
    monitorSeries({ target_type: 'instance', metric: 'inst_up', hours: 24 }),
    monitorSeries({ target_type: 'tunnel', metric: 'tunnel_up', hours: 24 }),
  ])
  inst24.value = i24.points
  tun24.value = t24.points
}

function onStream(d: { engine: EngineStatus; alertsFiring: number; events: EventRow[] }) {
  eng.value = { ...d.engine, alertsFiring: d.alertsFiring }
  evs.value = d.events
}

onMounted(() => {
  load()
  openStream('/api/v1/stream/status/', onStream)
  timer = window.setInterval(load, 30000)
})
onUnmounted(() => window.clearInterval(timer))
</script>
