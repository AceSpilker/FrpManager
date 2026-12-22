<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">仪表盘</h1>
        <p class="page-desc">{{ ov ? `实例运行 ${ov.instances.running}/${ov.instances.total} · 隧道在线 ${ov.tunnels.online}/${ov.tunnels.total} · 节点可达 ${ov.nodes.reachable}/${ov.nodes.total}` : '加载中…' }}</p></div></div>
      <div class="page-actions">
        <button class="btn btn-primary" @click="$router.push('/import')"><Icon name="upload" />导入配置</button>
      </div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <div class="grid g-2">
      <div class="card"><div class="card-body">
        <h3 class="card-title"><Icon name="user" />当前会话</h3>
        <div class="kv">
          <div class="kv-item"><span>用户</span><b>{{ store.info?.nickname }}（{{ store.info?.userName }}）</b></div>
          <div class="kv-item"><span>角色</span><b>{{ store.info?.roles?.join(' / ') }}</b></div>
          <div class="kv-item"><span>登录方式</span><b>{{ store.info?.viaPrism ? '基座 Prism 登录互通' : '本地账号' }}</b></div>
        </div>
      </div></div>
      <div class="card"><div class="card-body">
        <h3 class="card-title"><Icon name="activity" />运行状态</h3>
        <div class="kv">
          <div class="kv-item"><span>frpc 默认程序</span><b class="mono">{{ ov?.frpcDefault ?? '—' }}</b></div>
          <div class="kv-item"><span>隧道异常</span><b class="num">{{ ov?.tunnels.bad ?? 0 }}</b></div>
          <div class="kv-item"><span>配置漂移</span><b class="num">{{ ov?.driftConfigs ?? 0 }}</b></div>
        </div>
      </div></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'

import Icon from '@/components/Icon.vue'
import { monitorOverview, type Overview } from '@/api/frp'
import { useUserStore } from '@/stores/user'

const store = useUserStore()
const ov = ref<Overview | null>(null)
onMounted(async () => { ov.value = await monitorOverview() })
</script>
