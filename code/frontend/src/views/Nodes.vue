<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">节点</h1>
        <p class="page-desc">frps 服务端：自建或购买。延迟来自 TCP 探测，每 30 秒一次。</p></div></div>
      <div class="page-actions">
        <button class="btn" @click="probeAll"><Icon name="signal" />立即探测全部</button>
      </div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <div class="grid g-2" style="align-items:start">
      <div class="card" v-for="n in nodes" :key="n.id"><div class="card-body">
        <div style="display:flex;gap:10px;align-items:center">
          <Icon name="radio" />
          <b style="font-size:15px">{{ n.name }}</b>
          <span class="tag" :class="n.providerType === 'self' ? 'tag-cyan' : 'tag-violet'">{{ n.providerType === 'self' ? '自建' : '购买' }}</span>
          <span class="pill" :class="n.status === 'reachable' ? 'pill-green' : 'pill-red'" style="margin-left:auto"><span class="dot" />{{ n.status === 'reachable' ? '可达' : '不可达' }}</span>
        </div>
        <div class="kv" style="margin-top:10px">
          <div class="kv-item"><span>地址</span><b class="mono">{{ n.host }}:{{ n.port }}</b></div>
          <div class="kv-item"><span>延迟</span><b class="num">{{ n.latencyMs === null ? '—' : n.latencyMs + ' ms' }}</b></div>
          <div class="kv-item"><span>实例 / 隧道</span><b class="num">{{ n.instances }} / {{ n.tunnels }}</b></div>
          <div class="kv-item" v-if="n.expireAt"><span>到期</span><b>{{ n.expireAt }}</b></div>
        </div>
        <div v-if="n.series.length" class="muted mono" style="font-size:11.5px;margin-top:8px">
          最近探测：{{ n.series.slice(-5).map(s2 => s2.t + (s2.ok ? ' ' + s2.ms + 'ms' : ' 失败')).join(' · ') }}
        </div>
        <button class="btn btn-xs btn-ghost" style="margin-top:8px" @click="probeOne(n)"><Icon name="signal" />立即探测</button>
      </div></div>
    </div>
    <el-empty v-if="!nodes.length" description="还没有节点——导入配置后会按 serverAddr 自动归并创建" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'

import Icon from '@/components/Icon.vue'
import { request } from '@/utils/request'

const nodes = ref<any[]>([])

async function load() { nodes.value = await request({ url: 'nodes/', method: 'GET' }) }
async function probeAll() {
  await request({ url: 'nodes/probe/', method: 'POST' })
  ElMessage.success('已探测全部节点')
  await load()
}
async function probeOne(n: any) {
  await request({ url: 'nodes/probe/', method: 'POST', data: { ids: [n.id] } })
  ElMessage.success(`已探测 ${n.name}`)
  await load()
}
onMounted(load)
</script>
