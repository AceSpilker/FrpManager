<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">告警</h1>
        <p class="page-desc">触发即写事件；确认只记录、不停止通知；恢复由系统自动判定。</p></div></div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <div class="tabs">
      <div v-for="t in tabsDef" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="tab = t.key; load()">
        {{ t.label }}<span class="cnt">{{ counts[t.key] ?? 0 }}</span>
      </div>
    </div>
    <div class="card"><div class="card-body" style="overflow:auto">
      <table class="tbl" v-if="tab === 'events'">
        <thead><tr><th>级别</th><th>标题</th><th>对象</th><th>规则</th><th>触发</th><th>状态</th><th style="width:160px">操作</th></tr></thead>
        <tbody>
          <tr v-for="e in events" :key="e.id">
            <td><span class="pill" :class="e.severity === 'critical' ? 'pill-red' : e.severity === 'warn' ? 'pill-amber' : 'pill-blue'"><span class="dot" />{{ sevText[e.severity] }}</span></td>
            <td><b>{{ e.title }}</b><div class="sub muted">{{ e.detail }}</div></td>
            <td class="mono">{{ e.target }}</td>
            <td><span class="tag tag-mono">{{ e.rule }}</span></td>
            <td class="muted">{{ e.since }}</td>
            <td><span class="pill" :class="'pill-' + statePill[e.state]"><span class="dot" />{{ stateText[e.state] }}</span></td>
            <td><div class="actions" v-if="e.state !== 'resolved'">
              <button class="btn btn-xs btn-ghost" @click="ack(e)">确认</button>
              <button class="btn btn-xs btn-ghost" @click="resolve(e)">恢复</button>
            </div></td>
          </tr>
        </tbody>
      </table>
      <table class="tbl" v-else-if="tab === 'rules'">
        <thead><tr><th>规则</th><th>级别</th><th>条件</th><th>状态</th><th style="width:90px">操作</th></tr></thead>
        <tbody>
          <tr v-for="r in rules" :key="r.code">
            <td><b>{{ r.name }}</b><div class="sub muted mono">{{ r.code }}</div></td>
            <td><span class="pill" :class="r.severity === 'critical' ? 'pill-red' : r.severity === 'warn' ? 'pill-amber' : 'pill-blue'"><span class="dot" />{{ sevText[r.severity] }}</span></td>
            <td>{{ r.desc }}</td>
            <td><span class="pill" :class="r.enabled ? 'pill-green' : 'pill-gray'"><span class="dot" />{{ r.enabled ? '启用' : '停用' }}</span></td>
            <td><span class="switch" :class="{ on: r.enabled }" @click="toggleRule(r)" /></td>
          </tr>
        </tbody>
      </table>
      <el-empty v-else description="M3 后续接入：通知渠道（Webhook / 邮件）与静默规则" />
    </div></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'

import Icon from '@/components/Icon.vue'
import { request } from '@/utils/request'

const tab = ref('events')
const events = ref<any[]>([])
const rules = ref<any[]>([])
const silences = ref<any[]>([])
const tabsDef = [{ key: 'events', label: '告警事件' }, { key: 'rules', label: '规则' }, { key: 'channels', label: '通知渠道' }, { key: 'silences', label: '静默' }]
const sevText: Record<string, string> = { critical: '严重', warn: '警告', info: '提示' }
const stateText: Record<string, string> = { firing: '未处理', acknowledged: '已确认', resolved: '已恢复' }
const statePill: Record<string, string> = { firing: 'red', acknowledged: 'amber', resolved: 'gray' }
const counts = computed(() => ({ events: events.value.length, rules: rules.value.length, channels: 0, silences: silences.value.length }))

async function load() {
  if (tab.value === 'events') events.value = await request({ url: 'alerts/events/', method: 'GET' })
  if (tab.value === 'rules') rules.value = await request({ url: 'alerts/rules/', method: 'GET' })
  if (tab.value === 'silences') silences.value = await request({ url: 'alerts/silences/', method: 'GET' })
}
async function ack(e: any) {
  await request({ url: `alerts/events/${e.id}/ack/`, method: 'POST', data: { note: '' } })
  ElMessage.success('已确认（不停止通知）')
  await load()
}
async function resolve(e: any) {
  await request({ url: `alerts/events/${e.id}/resolve/`, method: 'POST' })
  notify('info', '已标记恢复')
  await load()
}
async function toggleRule(r: any) {
  await request({ url: `alerts/rules/${r.code}/`, method: 'PATCH', data: { enabled: !r.enabled } })
  r.enabled = !r.enabled
  ElMessage.success(r.enabled ? '规则已启用' : '规则已停用')
}
onMounted(load)
</script>
