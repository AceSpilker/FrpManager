<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">成员与角色</h1>
        <p class="page-desc">账号由基座 Prism 统一管理，这里只分配本系统内的角色。</p></div></div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <div class="card list-card"><div class="card-body" style="overflow:auto;max-height:64vh">
      <table class="tbl">
        <thead><tr><th>成员</th><th>部门</th><th>本地角色</th><th>来源</th><th>最近登录</th><th>状态</th></tr></thead>
        <tbody>
          <tr v-for="m in members" :key="m.id">
            <td><b>{{ m.nickname }}</b><div class="sub muted mono">{{ m.username }}</div></td>
            <td>{{ m.dept || '—' }}</td>
            <td>
              <span v-for="r in m.roles" :key="r" class="tag tag-cyan" style="margin-right:4px">{{ r }}</span>
              <span v-if="!m.roles.length" class="muted">—</span>
            </td>
            <td>{{ m.viaPrism ? '基座' : '本地' }}</td>
            <td class="muted">{{ m.lastLogin }}</td>
            <td><span class="pill" :class="m.status ? 'pill-green' : 'pill-gray'"><span class="dot" />{{ m.status ? '启用' : '停用' }}</span></td>
          </tr>
        </tbody>
      </table>
    </div></div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { listMembers, type MemberRow } from '@/api/frp'

const members = ref<MemberRow[]>([])
onMounted(async () => { members.value = await listMembers() })
</script>
