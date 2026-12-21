<template>
  <el-result icon="info" title="404 未找到" sub-title="页面不存在或已被移动。">
    <template #extra><el-button type="primary" @click="$router.push('/dashboard')">回仪表盘</el-button></template>
  </el-result>
</template>
