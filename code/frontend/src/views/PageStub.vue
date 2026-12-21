<template>
  <el-empty :description="`「${title}」页面按原型（prototype/）与 docs/modules.html 在 M4 实现`" />
</template>

<script setup lang="ts">
defineProps<{ page?: string }>()
const title = window.location.hash.replace(/^#\//, '') || '该'
</script>
