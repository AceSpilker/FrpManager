<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">仪表盘</h1>
        <p class="page-desc">总览 · 登录链路已打通；页面按 M4 对照 prototype/ 逐页实现。</p></div></div>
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
        <h3 class="card-title"><Icon name="activity" />下一步</h3>
        <p class="muted" style="line-height:1.9">
          · M1 配置引擎已就绪：试试左侧「导入配置」，粘贴一份服务商导出的 TOML<br />
          · M2 进程引擎（run_engine）上线后，实例可启动并出现精确状态<br />
          · 其余页面按 M4 对照 prototype/ 逐页实现
        </p>
      </div></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/Icon.vue'
import { useUserStore } from '@/stores/user'

const store = useUserStore()
</script>
