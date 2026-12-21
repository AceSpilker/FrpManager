<template>
  <div class="center">
    <el-card class="card">
      <template v-if="state === 'loading'"><el-icon class="spin is-loading"><Loading /></el-icon><p>正在使用基座账号登录，请稍候…</p></template>
      <template v-else>
        <p>{{ errText }}</p>
        <el-space>
          <el-button @click="retry">重试登录互通</el-button>
          <el-button type="primary" @click="router.push('/login?local=1')">使用本地账号登录</el-button>
        </el-space>
      </template>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Loading } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'

import { consumeTicket } from '@/sso/prism'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const store = useUserStore()
const state = ref<'loading' | 'error'>('loading')
const errText = ref('')

async function run() {
  state.value = 'loading'
  try {
    const ticket = await consumeTicket()
    await store.loginByPrism(ticket)
    ElMessage.success('登录成功')
    router.push('/dashboard')
  } catch (err) {
    state.value = 'error'
    errText.value = (err as Error).message || '登录未完成'
  }
}

onMounted(run)
const retry = run
</script>

<style scoped>
.center { height: 100%; display: grid; place-items: center; }
.card { width: 420px; text-align: center; padding: 10px; }
.spin { font-size: 28px; color: var(--p); }
</style>
