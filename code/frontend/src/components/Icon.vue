<template>
  <svg class="ico" :style="size ? { width: size + 'px', height: size + 'px' } : undefined" aria-hidden="true">
    <use :href="`#i-${name}`" />
  </svg>
</template>

<script setup lang="ts">
defineProps<{ name: string; size?: number }>()
</script>
