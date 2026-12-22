<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">监控中心</h1>
        <p class="page-desc">当前状态总览：实例、隧道、节点与告警。指标图表在 M3 聚合任务上线后补齐。</p></div></div>
      <div class="page-actions"><button class="btn" @click="load"><Icon name="refresh" />刷新</button></div>
    </div>
    <div class="strip" style="margin-bottom:14px">
      <div><Icon name="box" />实例 <b>{{ ov.instances.running }} / {{ ov.instances.total }}</b><span>运行 / 总数</span></div>
      <div><Icon name="route" />隧道在线 <b>{{ ov.tunnels.online }} / {{ ov.tunnels.total }}</b></div>
      <div><Icon name="radio" />节点可达 <b>{{ ov.nodes.reachable }} / {{ ov.nodes.total }}</b></div>
      <div><Icon name="bell" />告警 <b :style="ov.alerts.firing ? 'color:var(--red-text)' : ''">{{ ov.alerts.firing }}</b><span>未恢复</span></div>
    </div>
  </div>
  <div class="pg-body lay-1" v-if="ov">
    <div class="grid g-2" style="align-items:start">
      <div class="card"><div class="card-body">
        <h3 class="card-title"><Icon name="route" />隧道状态</h3>
        <table class="tbl" style="margin-top:8px">
          <thead><tr><th>隧道</th><th>实例</th><th>状态</th></tr></thead>
          <tbody>
            <tr v-for="t in tunnels" :key="t.id">
              <td class="mono">{{ t.name }}</td><td>{{ t.instance }}</td>
              <td><span class="pill" :class="'pill-' + tunPill[t.status]"><span class="dot" />{{ tunText[t.status] ?? t.status }}</span></td>
            </tr>
          </tbody>
        </table>
      </div></div>
      <div class="card"><div class="card-body">
        <h3 class="card-title"><Icon name="radio" />节点延迟</h3>
        <table class="tbl" style="margin-top:8px">
          <thead><tr><th>节点</th><th>状态</th><th>延迟</th><th>实例 / 隧道</th></tr></thead>
          <tbody>
            <tr v-for="n in nodes" :key="n.id">
              <td><b>{{ n.name }}</b><div class="sub muted mono">{{ n.host }}:{{ n.port }}</div></td>
              <td><span class="pill" :class="n.status === 'reachable' ? 'pill-green' : 'pill-red'"><span class="dot" />{{ n.status === 'reachable' ? '可达' : '不可达' }}</span></td>
              <td class="num">{{ n.latencyMs === null ? '—' : n.latencyMs + ' ms' }}</td>
              <td class="num">{{ n.instances }} / {{ n.tunnels }}</td>
            </tr>
          </tbody>
        </table>
        <button class="btn btn-xs btn-ghost" style="margin-top:8px" @click="probeAll"><Icon name="signal" />立即探测全部节点</button>
      </div></div>
    </div>
    <div class="card" style="margin-top:14px"><div class="card-body">
      <h3 class="card-title"><Icon name="archive" />配置原件核对（漂移检测）</h3>
      <p v-if="!ov.driftConfigs" class="muted" style="font-size:12.5px">全部一致。每日 04:10 巡检在跑。</p>
      <p v-else class="muted" style="font-size:12.5px;color:var(--amber-text)">有 {{ ov.driftConfigs }} 份配置的原件哈希与版本记录不一致——去配置文件库查看。</p>
    </div></div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { ElMessage } from 'element-plus'

import Icon from '@/components/Icon.vue'
import { listInstances, listTunnels } from '@/api/frp'
import { request } from '@/utils/request'

const ov = ref<Record<string, any> | null>(null)
const tunnels = ref<any[]>([])
const nodes = ref<any[]>([])
let timer: number | undefined

const tunText: Record<string, string> = { ONLINE: '在线', OFFLINE: '离线', START_ERROR: '启动被拒', CHECK_FAILED: '健康检查失败', DISABLED: '已停用', UNKNOWN: '未知' }
const tunPill: Record<string, string> = { ONLINE: 'green', OFFLINE: 'gray', START_ERROR: 'red', CHECK_FAILED: 'amber', DISABLED: 'gray', UNKNOWN: 'gray' }

async function load() {
  ov.value = await request({ url: 'monitor/overview/', method: 'GET' })
  tunnels.value = await request({ url: 'monitor/availability/', method: 'GET' })
  nodes.value = await request({ url: 'nodes/', method: 'GET' })
}
async function probeAll() {
  await request({ url: 'nodes/probe/', method: 'POST' })
  ElMessage.success('已探测全部节点')
  await load()
}
onMounted(() => { load(); timer = window.setInterval(load, 10000) })
onUnmounted(() => window.clearInterval(timer))
</script>
