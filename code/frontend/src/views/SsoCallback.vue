<template>
  <div class="login"><div class="login-form-side" style="width:100%">
    <div class="login-card" style="text-align:center">
      <template v-if="state === 'loading'"><p>正在使用基座账号登录，请稍候…</p></template>
      <template v-else>
        <p>{{ errText }}</p>
        <div style="display:flex;gap:8px;justify-content:center;margin-top:10px">
          <button class="btn" @click="run">重试登录互通</button>
          <button class="btn btn-primary" @click="$router.push('/login?local=1')">使用本地账号登录</button>
        </div>
      </template>
    </div>
  </div></div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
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
    router.push('/dashboard')
  } catch (err) {
    state.value = 'error'
    errText.value = (err as Error).message || '登录未完成'
  }
}
onMounted(run)
</script>
