<template>
  <el-card>
    <template #header><b>M0 · 登录链路已打通</b></template>
    <p>当前用户：{{ store.info?.nickname }}（{{ store.info?.userName }}）· 角色 {{ store.info?.roles.join(' / ') }}</p>
    <p>登录方式：{{ store.info?.viaPrism ? '基座 Prism 登录互通' : '本地账号' }}</p>
    <p class="tip">实例 / 隧道 / 监控等页面按 M1–M4 里程碑在本原型（prototype/）对照下逐页实现。</p>
  </el-card>
</template>

<script setup lang="ts">
import { useUserStore } from '@/stores/user'

const store = useUserStore()
</script>

<style scoped>
.tip { color: var(--t3); font-size: 12.5px; }
</style>
