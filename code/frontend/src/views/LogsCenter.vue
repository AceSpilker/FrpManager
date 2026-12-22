<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">日志中心</h1>
        <p class="page-desc">frpc 运行日志（每实例轮转 10MB × 5）与应用自身日志（app.log），均已脱敏。</p></div></div>
      <div class="page-actions">
        <span class="cbx" :class="{ on: tail }" @click="tail = !tail"><Icon name="check" /></span>
        <span class="muted" style="margin-right:12px;font-size:12.5px">实时尾随</span>
      </div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <div class="tabs">
      <div class="tab" :class="{ active: src === 'frpc' }" @click="src = 'frpc'; load()">frpc 日志</div>
      <div class="tab" :class="{ active: src === 'system' }" @click="src = 'system'; load()">系统日志</div>
    </div>
    <div class="card list-card"><div class="card-body" style="overflow:auto;max-height:66vh">
      <template v-if="src === 'frpc'">
        <div v-for="g in frpcGroups" :key="g.instanceId" style="margin-bottom:16px">
          <h4 style="margin:0 0 6px"><Icon name="terminal" /> {{ g.instanceName }}
            <span class="muted" style="font-weight:400;font-size:12px">· {{ g.lines.length }} 行</span></h4>
          <pre class="codebox-body" style="border-radius:10px;max-height:240px;overflow:auto">{{ g.lines.join('\n') || '（暂无输出）' }}</pre>
        </div>
        <el-empty v-if="!frpcGroups.length" description="还没有实例产生日志" />
      </template>
      <pre v-else class="codebox-body" style="border-radius:10px;max-height:60vh;overflow:auto">{{ systemLines.join('\n') || '（暂无）' }}</pre>
    </div></div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

import Icon from '@/components/Icon.vue'
import { request } from '@/utils/request'

const src = ref<'frpc' | 'system'>('frpc')
const tail = ref(true)
const frpcGroups = ref<{ instanceId: number; instanceName: string; lines: string[] }[]>([])
const systemLines = ref<string[]>([])
let timer: number | undefined

async function load() {
  if (src.value === 'frpc') {
    const groups = await request<{ instanceId: number; instanceName: string; lines: string[] }[]>({ url: 'logs/frpc/', method: 'GET', params: { lines: 120 } })
    frpcGroups.value = groups.filter(g => g.lines.length)
  } else {
    const r = await request<{ lines: string[] }>({ url: 'logs/system/', method: 'GET', params: { lines: 120 } })
    systemLines.value = r.lines
  }
}
onMounted(() => { load(); timer = window.setInterval(() => { if (tail.value) load() }, 4000) })
onUnmounted(() => window.clearInterval(timer))
</script>
