<template>
  <div class="login">
    <div class="login-brand">
      <div class="login-logo">FM</div>
      <div class="login-slogan">
        <h1>导入即运行，原名不改<br />把每一道隧道都看清楚</h1>
        <div class="login-feats">
          <div class="login-feat"><Icon name="upload" />配置文件导入即运行</div>
          <div class="login-feat"><Icon name="git-branch" />隧道名逐字符不变</div>
          <div class="login-feat"><Icon name="activity" />六层监控 · 分层告警</div>
          <div class="login-feat"><Icon name="shield-check" />账号由基座统一管理</div>
        </div>
      </div>
      <div class="login-foot-brand">V1.0 · frp Tunnel Management · 登录互通 Prism</div>
    </div>
    <div class="login-form-side">
      <div class="login-card">
        <h2>本地账号登录</h2>
        <p class="muted" style="margin: 0 0 16px">应急入口，仅在基座不可用时使用。经基座同步的影子用户没有本地口令。</p>
        <div class="field"><label>用户名</label><input v-model="form.userName" class="finput" autocomplete="username" /></div>
        <div class="field"><label>密码</label><input v-model="form.password" class="finput" type="password" autocomplete="current-password" /></div>
        <div class="field">
          <label>验证码</label>
          <div style="display:flex;gap:8px">
            <input v-model="form.captchaCode" class="finput" maxlength="4" />
            <img v-if="captcha.image" :src="captcha.image" title="点击刷新" style="height:34px;border-radius:8px;cursor:pointer" @click="refresh" />
          </div>
        </div>
        <button class="btn btn-primary" style="width:100%;margin-top:6px" :disabled="loading" @click="submit">
          {{ loading ? '登录中…' : '登 录' }}
        </button>
        <p v-if="errText" class="err">{{ errText }}</p>
        <div class="login-foot">登录互通不可用时，隧道运行不受影响</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import Icon from '@/components/Icon.vue'
import { getCaptcha } from '@/api/auth'
import { BizFail } from '@/utils/request'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const route = useRoute()
const store = useUserStore()
const form = reactive({ userName: '', password: '', captchaKey: '', captchaCode: '' })
const captcha = ref({ key: '', image: '' })
const loading = ref(false)
const errText = ref('')

async function refresh() {
  captcha.value = await getCaptcha()
  form.captchaKey = captcha.value.key
  form.captchaCode = ''
}

async function submit() {
  loading.value = true
  errText.value = ''
  try {
    await store.login(form)
    router.push((route.query.back as string) || '/dashboard')
  } catch (err) {
    const detail = (err as BizFail).data as { detail?: string } | undefined
    errText.value = detail?.detail ?? '登录失败'
    await refresh()
  } finally {
    loading.value = false
  }
}

onMounted(refresh)
</script>

<style scoped>
.login { display: grid; grid-template-columns: 1fr 1fr; height: 100%; }
.login-brand { background: var(--p-grad); color: #fff; padding: 44px 48px; display: flex; flex-direction: column; overflow: hidden; }
.login-logo { width: 44px; height: 44px; border-radius: 12px; background: rgba(255,255,255,.16); display: grid; place-items: center; font-weight: 800; }
.login-slogan { margin-top: auto; margin-bottom: auto; }
.login-slogan h1 { font-size: 30px; line-height: 1.4; margin: 0 0 18px; }
.login-feats { display: grid; gap: 10px; opacity: .95; }
.login-feat { display: flex; gap: 8px; align-items: center; font-size: 13.5px; }
.login-foot-brand { font-size: 12px; opacity: .8; }
.login-form-side { display: grid; place-items: center; }
.login-card { width: 440px; background: #fff; border: 1px solid var(--border); border-radius: 16px; padding: 34px 36px 26px; box-shadow: 0 12px 40px -18px rgba(23,34,59,.2); }
.login-card h2 { margin: 0 0 6px; font-size: 20px; }
.err { color: var(--red-text); font-size: 12.5px; margin-top: 8px; }
.login-foot { margin-top: 14px; text-align: center; color: var(--t3); font-size: 12px; }
.muted { color: var(--t3); }
</style>
