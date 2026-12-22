<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">审计日志</h1>
        <p class="page-desc">所有写操作与登录行为都在本地留底，并按三类回传基座。</p></div></div>
      <div class="page-actions"><button class="btn" @click="load"><Icon name="refresh" />刷新</button></div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <div class="tabs">
      <div class="tab" :class="{ active: tab === 'ops' }" @click="tab = 'ops'">操作日志</div>
      <div class="tab" :class="{ active: tab === 'logins' }" @click="tab = 'logins'">登录日志</div>
    </div>
    <div class="card list-card"><div class="card-body" style="overflow:auto;max-height:64vh">
      <table class="tbl" v-if="tab === 'ops'">
        <thead><tr><th>时间</th><th>操作人</th><th>模块</th><th>动作</th><th>结果</th><th>IP</th><th>trace_id</th></tr></thead>
        <tbody>
          <tr v-for="o in ops" :key="o.id">
            <td class="mono muted">{{ o.time }}</td>
            <td><b>{{ o.user }}</b></td>
            <td><span class="tag tag-mono">{{ o.module }}</span></td>
            <td class="mono">{{ o.action }}</td>
            <td><span class="pill" :class="o.ok ? 'pill-green' : 'pill-red'"><span class="dot" />{{ o.ok ? '成功' : '失败' }}</span></td>
            <td class="mono muted">{{ o.ip }}</td>
            <td class="mono muted">{{ o.traceId }}</td>
          </tr>
        </tbody>
      </table>
      <table class="tbl" v-else>
        <thead><tr><th>时间</th><th>用户</th><th>方式</th><th>结果</th><th>IP</th></tr></thead>
        <tbody>
          <tr v-for="l in logins" :key="l.id">
            <td class="mono muted">{{ l.time }}</td>
            <td><b>{{ l.user }}</b></td>
            <td>{{ l.way === 'SSO' ? '基座互通' : '本地' }}</td>
            <td><span class="pill" :class="l.ok ? 'pill-green' : 'pill-red'"><span class="dot" />{{ l.ok ? '成功' : (l.code || '失败') }}</span></td>
            <td class="mono muted">{{ l.ip }}</td>
          </tr>
        </tbody>
      </table>
    </div></div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import Icon from '@/components/Icon.vue'
import { auditLogins, auditOperations } from '@/api/frp'

const tab = ref('ops')
const ops = ref<any[]>([])
const logins = ref<any[]>([])

async function load() {
  ops.value = await auditOperations()
  logins.value = await auditLogins()
}
onMounted(load)
</script>
