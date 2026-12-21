<template>
  <el-container class="layout">
    <el-aside width="220px" class="sider">
      <div class="brand">FM FrpManager</div>
      <el-menu :default-active="$route.path" router class="menu">
        <template v-for="group in store.menus" :key="group.label">
          <div class="group-label">{{ group.label }}</div>
          <el-menu-item v-for="item in group.items" :key="item.key" :index="item.path">
            {{ item.title }}
          </el-menu-item>
        </template>
      </el-menu>
    </el-aside>
    <el-container>
      <el-header class="header">
        <span class="crumb">{{ ($route.meta.title as string) || 'FrpManager' }}</span>
        <el-dropdown @command="(cmd: string) => cmd === 'logout' && doLogout()">
          <span class="user">{{ store.info?.nickname || store.info?.userName }}</span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="logout">退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </el-header>
      <el-main class="main"><router-view /></el-main>
    </el-container>
  </el-container>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'

import { useUserStore } from '@/stores/user'

const store = useUserStore()
const router = useRouter()

async function doLogout() {
  await store.logout()
  router.push('/login')
}
</script>

<style scoped>
.layout { height: 100%; }
.sider { background: var(--surface); border-right: 1px solid var(--border); }
.brand { font-weight: 700; padding: 18px 16px; color: var(--p-strong); }
.group-label { font-size: 11.5px; color: var(--t3); padding: 12px 16px 4px; }
.menu { border-right: 0; }
.header { display: flex; align-items: center; justify-content: space-between; background: var(--surface); border-bottom: 1px solid var(--border); }
.crumb { font-weight: 650; }
.user { cursor: pointer; color: var(--t2); }
.main { padding: 16px; }
</style>
