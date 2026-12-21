<template>
  <div class="pg-body lay-1"><div class="card"><div class="empty">
    <Icon name="inbox" /><b>404 未找到</b><div>页面不存在或已被移动。</div>
    <button class="btn btn-primary" style="margin-top:10px" @click="$router.push('/dashboard')">回仪表盘</button>
  </div></div></div>
</template>

<script setup lang="ts">
import Icon from '@/components/Icon.vue'
</script>
