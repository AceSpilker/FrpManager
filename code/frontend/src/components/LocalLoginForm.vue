<template>
  <div>
    <div class="field"><label>用户名</label><input v-model="form.userName" class="finput" autocomplete="username" /></div>
    <div class="field"><label>密码</label><input v-model="form.password" class="finput" type="password" autocomplete="current-password" /></div>
    <div class="field"><label>验证码</label>
      <div style="display:flex;gap:8px">
        <input v-model="form.captchaCode" class="finput" maxlength="4" />
        <img v-if="captcha.image" :src="captcha.image" title="点击刷新" style="height:34px;border-radius:8px;cursor:pointer" @click="refresh" />
      </div>
    </div>
    <button class="btn btn-primary" style="width:100%" :disabled="loading" @click="submit">{{ loading ? '登录中…' : '登 录' }}</button>
    <p v-if="errText" style="color:var(--red-text);font-size:12.5px">{{ errText }}</p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

import { getCaptcha } from '@/api/auth'
import { BizFail } from '@/utils/request'
import { useUserStore } from '@/stores/user'

const emit = defineEmits<{ done: [] }>()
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
    emit('done')
  } catch (err) {
    errText.value = ((err as BizFail).data as { detail?: string })?.detail ?? '登录失败'
    await refresh()
  } finally {
    loading.value = false
  }
}
onMounted(refresh)
</script>
