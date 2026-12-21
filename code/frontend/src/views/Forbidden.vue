<template>
  <el-result icon="warning" title="403 无权限" sub-title="缺少访问该页面的权限串，请联系管理员分配角色。">
    <template #extra><el-button type="primary" @click="$router.push('/dashboard')">返回仪表盘</el-button></template>
  </el-result>
</template>
