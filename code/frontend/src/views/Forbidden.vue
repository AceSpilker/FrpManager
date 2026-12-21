<template>
  <div class="pg-body lay-1"><div class="card"><div class="empty">
    <Icon name="shield-off" /><b>403 无权限</b><div>缺少访问该页面的权限串，请联系管理员分配角色。</div>
    <button class="btn btn-primary" style="margin-top:10px" @click="$router.push('/dashboard')">返回仪表盘</button>
  </div></div></div>
</template>

<script setup lang="ts">
import Icon from '@/components/Icon.vue'
</script>
