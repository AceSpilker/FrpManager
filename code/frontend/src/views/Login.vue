<template>
  <div class="login-page">
    <div class="brand-pane">
      <div class="logo">FM FrpManager</div>
      <div class="slogan">
        <h1>导入即运行，原名不改<br />把每一道隧道都看清楚</h1>
        <ul>
          <li>配置文件导入即运行</li>
          <li>隧道名逐字符不变</li>
          <li>六层监控 · 分层告警</li>
        </ul>
      </div>
    </div>
    <div class="form-pane">
      <el-card class="card">
        <h2>登录 FrpManager</h2>
        <el-button v-if="prismOk" type="primary" size="large" class="prism-btn" :loading="ssoLoading" @click="prismLogin">
          使用基座账号登录
        </el-button>
        <el-divider v-if="prismOk">或</el-divider>
        <el-collapse v-model="expanded" v-if="prismOk">
          <el-collapse-item title="使用本地账号登录" name="local">
            <LocalForm @done="onLoggedIn" />
          </el-collapse-item>
        </el-collapse>
        <LocalForm v-else @done="onLoggedIn" />
        <p class="foot">账号由基座 Prism 统一管理 · 生产环境请使用 HTTPS</p>
      </el-card>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useRouter } from 'vue-router'

import LocalForm from '@/components/LocalLoginForm.vue'
import { prismAvailable, startSsoLogin } from '@/sso/prism'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const store = useUserStore()
const prismOk = ref(prismAvailable())
const ssoLoading = ref(false)
const expanded = ref(prismOk.value && (route().query.local ? ['local'] : []))

function route() {
  return useRouter().currentRoute.value
}

onMounted(() => {
  // ?local=1 直接展开本地登录
  if (new URLSearchParams(location.hash.split('?')[1] ?? '').get('local')) expanded.value = ['local']
})

async function prismLogin() {
  ssoLoading.value = true
  try {
    await startSsoLogin()
  } catch {
    ElMessage.error('无法打开基座授权页，请确认基座地址配置（VITE_PRISM_BASE）')
  } finally {
    ssoLoading.value = false
  }
}

function onLoggedIn() {
  store.loaded = false
  router.push((router.currentRoute.value.query.back as string) || '/dashboard')
}
</script>

<style scoped>
.login-page { display: grid; grid-template-columns: 1fr 1fr; height: 100%; }
.brand-pane { background: var(--p-grad); color: #fff; padding: 48px; display: flex; flex-direction: column; justify-content: space-between; }
.logo { font-weight: 700; font-size: 18px; }
.slogan h1 { font-size: 30px; line-height: 1.4; }
.slogan ul { list-style: none; padding: 0; display: grid; gap: 8px; opacity: .92; }
.form-pane { display: grid; place-items: center; }
.card { width: 400px; }
.prism-btn { width: 100%; }
.foot { color: var(--t3); font-size: 12px; text-align: center; margin-top: 14px; }
</style>
