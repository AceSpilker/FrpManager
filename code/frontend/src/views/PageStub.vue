<template>
  <div class="pg-body lay-1"><div class="card"><div class="empty">
    <Icon name="inbox" /><b>该页面在 M4 按 prototype/ 原型实现</b>
    <div>路由已从后端菜单下发：{{ $route.path }}；页面规格见 docs/modules.html。</div>
  </div></div></div>
</template>

<script setup lang="ts">
import Icon from '@/components/Icon.vue'
</script>
