<template>
  <div class="pg-head">
    <div class="page-head">
      <div>
        <div style="min-width: 0">
          <h1 class="page-title">frpc 程序</h1>
          <p class="page-desc">多个版本并存，按实例指定。上传或下载后都会先校验再启用。</p>
        </div>
      </div>
      <div class="page-actions">
        <button class="btn" :disabled="checking" @click="checkNow">{{ checking ? '检查中…' : '检查更新' }}</button>
        <button class="btn" @click="modal = 'upload'"><Icon name="upload" />上传程序</button>
        <button class="btn btn-primary" @click="modal = 'download'"><Icon name="download" />从 GitHub 下载</button>
      </div>
    </div>
    <div class="strip" style="margin-bottom: 14px">
      <div><Icon name="package" />程序 <b>{{ rows.length }}</b></div>
      <div><Icon name="check-circle" />默认 <b>{{ def ? 'v' + def.version : '—' }}</b></div>
      <div><Icon name="scan-check" />已校验 <b>{{ verified }}</b></div>
      <div><Icon name="box" />被实例引用 <b>{{ usedTotal }}</b> 个</div>
    </div>
  </div>
  <div class="pg-body lay-1">

    <section class="card list-card">
      <div class="list-scroll">
        <div v-if="!rows.length" class="tbl-empty"><Icon name="inbox" /><div>还没有 frpc 程序，从 GitHub 下载或上传一个。</div></div>
        <div v-else class="tbl-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>版本</th><th>平台 / 架构</th><th>来源</th><th class="col-lg">SHA-256</th>
                <th>状态</th><th class="col-lg">使用中的实例</th><th class="col-xl">添加时间</th><th style="width: 220px">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="b in rows" :key="b.id">
                <td><b>v{{ b.version }}</b><span v-if="b.isDefault" class="tag tag-blue" style="margin-left: 6px">默认</span></td>
                <td><span class="tag tag-mono">{{ b.platform }}</span> <span class="tag tag-mono">{{ b.arch }}</span></td>
                <td>{{ sourceText[b.source] ?? b.source }}<span v-if="b.provider" class="muted"> · {{ b.provider }}</span></td>
                <td class="col-lg mono muted">{{ b.sha256 }}…</td>
                <td><span class="pill" :class="'pill-' + statusPill[b.status]"><span class="dot" />{{ statusText[b.status] ?? b.status }}</span></td>
                <td class="col-lg num">{{ b.used }} 个</td>
                <td class="col-xl muted">{{ b.time }}</td>
                <td>
                  <div class="actions">
                    <button v-if="!b.isDefault" class="btn btn-xs btn-ghost" @click="setDefault(b)">设为默认</button>
                    <button class="btn btn-xs btn-ghost" @click="verify(b)">校验</button>
                    <button class="btn btn-xs btn-danger" :disabled="b.used > 0"
                            :title="b.used > 0 ? '有 ' + b.used + ' 个实例正在使用，不能删除' : ''" @click="del(b)">删除</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </div>

  <!-- 从 GitHub 下载 -->
  <div v-if="modal === 'download'" class="modal-wrap" @mousedown.self="modal = null">
    <div class="modal w-md">
      <div class="modal-head">
        <div style="flex: 1">
          <div class="modal-title">从 GitHub 下载</div>
          <div class="modal-sub">fatedier/frp Releases · 下载后自动对照版本再入库</div>
        </div>
        <button class="x-btn" @click="modal = null"><Icon name="x" /></button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="field"><label>版本 <span class="req">*</span></label>
            <input v-model="dl.version" class="finput mono" placeholder="如 0.72.1" /></div>
          <div class="field"><label>平台</label>
            <select v-model="dl.platform" class="fselect">
              <option value="linux">linux</option><option value="darwin">darwin (macOS)</option><option value="windows">windows</option>
            </select></div>
          <div class="field"><label>架构</label>
            <select v-model="dl.arch" class="fselect"><option value="amd64">amd64 (x86_64)</option><option value="arm64">arm64</option></select></div>
          <div class="field full"><label>下载方式</label>
            <div class="switch-row">
              <div><b>镜像加速</b><span>经国内镜像代理下载，适合直连 GitHub 超时的情况</span></div>
              <button class="switch" :class="{ on: dl.mirror !== '' }" @click="dl.mirror = dl.mirror === '' ? MIRROR : ''" />
            </div>
          </div>
        </div>
        <div v-if="dlTask" class="notice" :class="dlTask.status === 'failed' ? 'danger' : dlTask.status === 'success' ? 'success' : 'info'" style="margin-top: 12px">
          <Icon :name="dlTask.status === 'failed' ? 'alert-circle' : dlTask.status === 'success' ? 'check-circle' : 'info'" />
          <div>
            <b>{{ dlTaskLabel }}</b>
            <div v-if="dlTask.status === 'running'">
              <div class="progress"><div class="bar" :style="barStyle" /></div>
              {{ dlStepText }} · {{ dlTask.pct }}%
            </div>
            <div v-else-if="dlTask.status === 'success'">已入库：v{{ dlTask.version }}（已校验）</div>
            <div v-else>{{ dlTask.error }}</div>
          </div>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" @click="modal = null">取消</button>
        <button class="btn btn-primary" :disabled="dlRunning" @click="startDownload"><Icon name="download" />开始下载</button>
      </div>
    </div>
  </div>

  <!-- 上传程序 -->
  <div v-if="modal === 'upload'" class="modal-wrap" @mousedown.self="modal = null">
    <div class="modal w-md">
      <div class="modal-head">
        <div style="flex: 1">
          <div class="modal-title">上传程序</div>
          <div class="modal-sub">单个 frpc 可执行文件或压缩包；上传后会执行 frpc -v 对照版本</div>
        </div>
        <button class="x-btn" @click="modal = null"><Icon name="x" /></button>
      </div>
      <div class="modal-body">
        <div class="form-grid">
          <div class="field"><label>文件 <span class="req">*</span></label><input type="file" @change="onFile" /></div>
          <div class="field"><label>版本号（frpc -v 失败时使用）</label><input v-model="up.version" class="finput mono" placeholder="如 0.72.1" /></div>
          <div class="field"><label>平台</label>
            <select v-model="up.platform" class="fselect"><option value="linux">linux</option><option value="darwin">darwin</option><option value="windows">windows</option></select></div>
          <div class="field"><label>架构</label>
            <select v-model="up.arch" class="fselect"><option value="amd64">amd64</option><option value="arm64">arm64</option></select></div>
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" @click="modal = null">取消</button>
        <button class="btn btn-primary" :disabled="!up.file" @click="doUpload">上传</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'

import Icon from '@/components/Icon.vue'
import { binaryDelete, binaryTask, binaryVerify, checkUpdate, downloadBinary, listBinaries, setDefaultBinary, uploadBinary, type BinaryRow, type DownloadTask } from '@/api/frp'
import { BizFail } from '@/utils/request'
import { notify } from '@/utils/toast'

const MIRROR = 'https://ghfast.top'
const rows = ref<BinaryRow[]>([])
const modal = ref<null | 'download' | 'upload'>(null)
const checking = ref(false)
const dl = reactive({ version: '', platform: 'linux', arch: 'amd64', mirror: '' })
const dlTask = ref<DownloadTask | null>(null)
let pollTimer: number | undefined
const up = reactive({ file: null as File | null, version: '', platform: 'linux', arch: 'amd64' })

const def = computed(() => rows.value.find(r => r.isDefault))
const verified = computed(() => rows.value.filter(r => r.status === 'verified').length)
const usedTotal = computed(() => rows.value.reduce((a, b) => a + b.used, 0))
const dlRunning = computed(() => dlTask.value?.status === 'running')
const barStyle = computed(() => ({ width: (dlTask.value?.pct ?? 0) + '%' }))
const dlTaskLabel = computed(() => ({ connect: '连接 GitHub Releases', download: '下载压缩包', extract: '解压 frpc', version: '执行 frpc -v', done: '入库完成', error: '下载失败' }[dlTask.value?.step ?? ''] ?? '下载中'))
const dlStepText = computed(() => ({ connect: '连接中…', download: '下载中', extract: '解压中', version: '校验版本', done: '完成', error: '失败' }[dlTask.value?.step ?? ''] ?? ''))
const sourceText: Record<string, string> = { github: 'GitHub', upload: '手动上传', provider: '服务商定制' }
const statusText: Record<string, string> = { verified: '已校验', unchecked: '未对照', damaged: '损坏' }
const statusPill: Record<string, string> = { verified: 'green', unchecked: 'amber', damaged: 'red' }

async function load() { rows.value = await listBinaries() }

function onFile(ev: Event) { up.file = (ev.target as HTMLInputElement).files?.[0] ?? null }

async function startDownload() {
  if (!dl.version.trim()) { notify('warn', '请填写版本号', '如 0.72.1'); return }
  const r = await downloadBinary({ version: dl.version.trim(), platform: dl.platform, arch: dl.arch, mirror: dl.mirror, setDefault: false })
    .catch((e: BizFail) => { notify('error', `下载任务启动失败（${e.msgCode ?? '网络'}）`); return null })
  if (!r) return
  dlTask.value = { status: 'running', step: 'connect', pct: 0 }
  pollTimer = window.setInterval(async () => {
    const t = await binaryTask(r.taskId).catch(() => null)
    if (!t) return
    dlTask.value = t
    if (t.status !== 'running') {
      window.clearInterval(pollTimer)
      await load()
    }
  }, 800)
}

async function checkNow() {
  checking.value = true
  try {
    const info = await checkUpdate()
    const has = rows.value.some(r => r.version === info.version)
    if (has) notify('info', '已是最新版本', `frp v${info.version}（发布于 ${info.publishedAt}）已在程序库`)
    else notify('info', `frp v${info.version} 已发布`, `发布于 ${info.publishedAt} · 点「从 GitHub 下载」获取`)
    await load()
  } catch {
    notify('error', '检查更新失败', 'GitHub 不可达，可稍后再试')
  } finally {
    checking.value = false
  }
}

async function doUpload() {
  if (!up.file) return
  const fd = new FormData()
  fd.append('file', up.file)
  fd.append('version', up.version)
  fd.append('platform', up.platform)
  fd.append('arch', up.arch)
  await uploadBinary(fd).catch((e: BizFail) => notify('error', `上传失败（${e.msgCode ?? '网络'}）`))
  modal.value = null
  notify('success', '已上传', '入库前请执行一次「校验」确认可执行')
  await load()
}

async function setDefault(b: BinaryRow) {
  await setDefaultBinary(b.id)
  ElMessage.success(`已设为默认程序：v${b.version}`)
  await load()
}

async function verify(b: BinaryRow) {
  const r = await binaryVerify(b.id)
  b.status = r.status
  notify(r.status === 'verified' ? 'success' : 'warn',
    r.status === 'verified' ? `校验通过：v${r.version}` : '校验未通过',
    r.shaOk ? 'SHA-256 一致，frpc -v 正常' : 'SHA-256 与入库记录不一致')
  await load()
}

async function del(b: BinaryRow) {
  const r = await binaryDelete(b.id).catch((e: BizFail) => {
    notify('warn', `删除失败（${e.msgCode}）`, String((e.data as { detail?: string })?.detail ?? ''))
    return null
  })
  if (r) notify('success', '已删除', `v${b.version} 已移出程序库`)
  await load()
}

onMounted(load)
onUnmounted(() => window.clearInterval(pollTimer))
</script>

<style scoped>
.progress { height: 6px; border-radius: 4px; background: var(--surface-3); overflow: hidden; margin: 6px 0; }
.bar { height: 100%; background: var(--p-grad); border-radius: 4px; transition: width 0.3s; }
</style>
