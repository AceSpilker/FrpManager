<template>
  <el-form label-position="top" @submit.prevent="submit">
    <el-form-item label="用户名">
      <el-input v-model="form.userName" autocomplete="username" />
    </el-form-item>
    <el-form-item label="密码">
      <el-input v-model="form.password" type="password" show-password autocomplete="current-password" />
    </el-form-item>
    <el-form-item label="验证码">
      <div class="captcha-row">
        <el-input v-model="form.captchaCode" maxlength="4" />
        <img v-if="captcha.image" :src="captcha.image" title="点击刷新" @click="refreshCaptcha" />
      </div>
    </el-form-item>
    <el-button type="primary" :loading="loading" class="submit" native-type="submit">登 录</el-button>
    <p v-if="errText" class="err">{{ errText }}</p>
  </el-form>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'

import { getCaptcha } from '@/api/auth'
import { BizFail } from '@/utils/request'
import { useUserStore } from '@/stores/user'

const emit = defineEmits<{ done: [] }>()
const store = useUserStore()
const form = reactive({ userName: '', password: '', captchaKey: '', captchaCode: '' })
const captcha = ref({ key: '', image: '' })
const loading = ref(false)
const errText = ref('')

async function refreshCaptcha() {
  captcha.value = await getCaptcha()
  form.captchaKey = captcha.value.key
  form.captchaCode = ''
}

async function submit() {
  loading.value = true
  errText.value = ''
  try {
    await store.login(form)
    ElMessage.success('登录成功')
    emit('done')
  } catch (err) {
    const detail = (err as BizFail).data as { detail?: string } | undefined
    errText.value = detail?.detail ?? '登录失败'
    await refreshCaptcha()
  } finally {
    loading.value = false
  }
}

onMounted(refreshCaptcha)
defineExpose({ refreshCaptcha })
</script>

<style scoped>
.captcha-row { display: flex; gap: 8px; width: 100%; }
.captcha-row img { height: 32px; cursor: pointer; border-radius: 4px; }
.submit { width: 100%; }
.err { color: var(--el-color-danger); font-size: 12.5px; }
</style>
