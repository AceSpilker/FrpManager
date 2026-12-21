<template>
  <div>
    <div class="pg-head">
      <div class="page-head">
        <div><div style="min-width:0"><h1 class="page-title">导入配置</h1>
          <p class="page-desc">一份配置文件 = 一个实例。导入不会修改任何隧道名称。</p></div></div>
      </div>
    </div>
    <div class="pg-body lay-auto-1fr">
      <div class="card"><div class="card-body wz-steps">
        <div v-for="(sd, idx) in STEPS" :key="sd[0]" class="wz-step"
             :class="{ done: idx + 1 < step, active: idx + 1 === step }"
             :style="idx + 1 < step ? 'cursor:pointer' : ''" @click="idx + 1 < step && (step = idx + 1)">
          <span class="no">{{ idx + 1 < step ? '✓' : idx + 1 }}</span>
          <div><b>{{ sd[0] }}</b><span>{{ sd[1] }}</span></div>
        </div>
      </div></div>

      <div class="card"><div class="card-body wz-main">
        <div class="wz-body">
          <!-- 第 1 步：选择来源 -->
          <template v-if="step === 1">
            <div class="src-cards">
              <div class="src-card" :class="{ active: source === 'paste' }" @click="source = 'paste'">
                <span class="ticon bg-blue"><Icon name="file-text" /></span>
                <b>粘贴内容</b><span>把服务商面板或文档里的配置原样贴进来</span>
              </div>
              <div class="src-card" :class="{ active: source === 'upload' }" @click="source = 'upload'">
                <span class="ticon bg-green"><Icon name="upload" /></span>
                <b>上传文件</b><span>支持 .toml / .ini / .yaml / .json，最大 2 MB</span>
              </div>
              <div class="src-card" :class="{ active: source === 'url' }" @click="source = 'url'">
                <span class="ticon bg-violet"><Icon name="globe" /></span>
                <b>从 URL 下载</b><span>输入服务商提供的配置下载链接</span>
              </div>
            </div>
            <div style="margin-top: 18px; max-width: 760px">
              <textarea v-if="source === 'paste'" v-model="content" class="ftextarea mono" style="min-height: 220px" spellcheck="false" placeholder="粘贴配置内容…" />
              <div v-else-if="source === 'upload'" class="dropzone" :class="{ has: filename }">
                <template v-if="filename">
                  <span class="ticon bg-green"><Icon name="check-circle" /></span>
                  <div style="flex:1"><b>{{ filename }}</b><span class="muted" style="display:block;font-size:12px">{{ bytes }} 字节 · 已读取</span></div>
                </template>
                <template v-else>
                  <Icon name="upload" />
                  <b>点击选择文件</b><span>.toml / .ini / .yaml / .json</span>
                  <input type="file" accept=".toml,.ini,.yaml,.yml,.json,.conf" style="position:absolute;inset:0;opacity:0;cursor:pointer" @change="onFile" />
                </template>
              </div>
              <div v-else style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px">
                <input v-model="url" class="finput mono" placeholder="https://…" spellcheck="false" />
                <button class="btn" @click="doParse">下载并解析</button>
              </div>
              <div class="muted" style="font-size:12px;margin-top:8px"><Icon name="info" /> 内容按原样解析，不会做任何改写；隧道名逐字符不变。</div>
            </div>
          </template>

          <!-- 第 2 步：解析与预检 -->
          <template v-else-if="step === 2">
            <div class="notice success" v-if="parsed">
              <Icon name="shield-check" />
              <div><b>原名保证</b><div>隧道名称 {{ parsed.identityNames.length }} 个，导入前后逐字符一致：{{ parsed.identityNames.join(' · ') || '（未发现隧道）' }}</div></div>
            </div>
            <div class="notice danger" v-else>
              <Icon name="alert-circle" />
              <div><b>解析失败</b><div>{{ parsedErr || '见右侧预检清单' }}</div></div>
            </div>
            <div class="grid g-2" style="margin-top:14px;align-items:start">
              <div>
                <h4 style="margin:4px 0 8px">解析结果</h4>
                <div class="kv" v-if="parsed" style="margin-bottom:12px">
                  <div class="kv-item"><span>服务端</span><b class="mono">{{ parsed.common.serverAddr }}:{{ parsed.common.serverPort }}</b></div>
                  <div class="kv-item"><span>user</span><b class="mono">{{ parsed.common.user || '—' }}</b></div>
                  <div class="kv-item"><span>认证</span><b>{{ parsed.common.hasToken ? 'token（已打码）' : '无' }}</b></div>
                  <div class="kv-item"><span>TLS</span><b>{{ parsed.common.tls ? '开' : '关' }}</b></div>
                </div>
                <table class="tbl" v-if="parsed && parsed.tunnels.length">
                  <thead><tr><th>全名</th><th>类型</th><th>本地</th><th>对外</th></tr></thead>
                  <tbody>
                    <tr v-for="t in parsed.tunnels" :key="t.fullName + t.type">
                      <td class="mono">{{ t.fullName }}</td><td>{{ t.type }}</td>
                      <td class="mono">{{ t.local }}</td><td class="mono">{{ t.remote || '—' }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div>
                <h4 style="margin:4px 0 8px">预检清单</h4>
                <div class="checks">
                  <div v-for="ch in checks" :key="ch.key" class="check" :class="ch.level">
                    <span class="check-ico"><Icon :name="checkIcon[ch.level]" /></span>
                    <div><b>{{ ch.msg }}</b></div>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- 第 3 步：运行设置 -->
          <template v-else-if="step === 3">
            <div class="form-grid" style="max-width: 720px">
              <div class="field"><label>实例名称 <span class="req">*</span></label>
                <input v-model="form.name" class="finput mono" placeholder="默认取配置名" /></div>
              <div class="field"><label>标签</label><input v-model="form.tags" class="finput" placeholder="逗号分隔，如：云隧, 媒体" /></div>
              <div class="field"><label>frpc 程序</label>
                <select v-model="form.binaryId" class="fselect">
                  <option value="">默认程序</option>
                  <option v-for="b in binaries" :key="b.id" :value="b.id">v{{ b.version }} · {{ b.platform }}/{{ b.arch }}</option>
                </select>
              </div>
              <div class="field full"><label>运行模式</label>
                <div class="radio-cards">
                  <div class="rc" :class="{ active: form.runMode === 'enhanced' }" @click="form.runMode = 'enhanced'">
                    <b>增强模式（推荐）</b><span>生成派生配置，开启本机管理接口，可读到每条隧道的精确状态、支持热重载</span>
                  </div>
                  <div class="rc" :class="{ active: form.runMode === 'native' }" @click="form.runMode = 'native'">
                    <b>原生模式</b><span>把原件原样交给 frpc，一个字都不动；状态靠日志推断</span>
                  </div>
                </div>
              </div>
              <div class="field full"><label>导入后立即启动并保持运行</label>
                <div class="switch-row"><div><b>导入后立即启动</b><span>engine（M2）上线后按期望状态拉起；当前导入为停止状态</span></div>
                  <button class="switch" :class="{ on: form.enabled }" @click="form.enabled = !form.enabled" /></div>
              </div>
            </div>
          </template>

          <!-- 第 4 步：完成 -->
          <template v-else>
            <div class="notice success"><Icon name="check-circle" />
              <div><b>导入完成</b><div>配置 {{ result?.configName }}（v{{ result?.versionNo }}）已入库；实例 {{ result?.instanceName }} 已创建{{ result?.enabled ? '，等待 engine 拉起' : '（停止状态）' }}。</div></div>
            </div>
            <div style="display:flex;gap:8px;margin-top:16px">
              <button class="btn btn-primary" @click="$router.push('/instances')">查看实例</button>
              <button class="btn" @click="$router.push('/configs')">打开配置文件库</button>
              <button class="btn" @click="restart">继续导入</button>
            </div>
          </template>
        </div>
        <div class="wz-foot">
          <button v-if="step > 1 && step < 4" class="btn" @click="step--">上一步</button>
          <button v-if="step === 1" class="btn btn-primary" :disabled="parsing || !canParse" @click="doParse">
            {{ parsing ? '解析中…' : '下一步：解析与预检' }}</button>
          <button v-if="step === 2 && parsed" class="btn btn-primary" @click="step = 3">下一步：运行设置</button>
          <button v-if="step === 3" class="btn btn-primary" :disabled="creating" @click="doCreate">
            {{ creating ? '导入中…' : '保存配置并创建实例' }}</button>
        </div>
      </div></div>
    </div>
    </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'

import Icon from '@/components/Icon.vue'
import { createConfig, listBinaries, parseConfig, type BinaryRow, type CheckItem, type ParseResult } from '@/api/frp'
import { BizFail, request } from '@/utils/request'
import { notify } from '@/utils/toast'

const STEPS = [['选择来源', '上传文件、粘贴内容或从 URL 下载'], ['解析与预检', '格式、语法与隧道身份核对'], ['运行设置', '实例名称、frpc 程序与运行模式'], ['完成', '保存原件并创建实例']] as const
const step = ref(1)
const source = ref<'paste' | 'upload' | 'url'>('paste')
const content = ref('')
const url = ref('')
const filename = ref('')
const bytes = ref(0)
const parsing = ref(false)
const creating = ref(false)
const parsed = ref<ParseResult | null>(null)
const parsedErr = ref('')
const checks = ref<CheckItem[]>([])
const binaries = ref<BinaryRow[]>([])
const result = ref<{ configName: string; versionNo: number; instanceName: string; enabled: boolean } | null>(null)
const form = reactive({ name: '', instanceName: '', tags: '', binaryId: undefined as number | undefined, runMode: 'enhanced', enabled: false })
const checkIcon = { pass: 'check-circle', warn: 'alert-triangle', fail: 'x-circle', info: 'info' }
const canParse = computed(() => source.value === 'url' ? !!url.value : !!content.value)

function onFile(ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0]
  if (!f) return
  filename.value = f.name
  bytes.value = f.size
  const reader = new FileReader()
  reader.onload = () => { content.value = String(reader.result ?? '') }
  reader.readAsText(f)
}

function guessName(text: string): string {
  const t = text.trim()
  if (t.startsWith('{')) return 'config.json'
  if (t.includes('[common]')) return 'config.ini'            // frp 旧版 INI 的标志段
  if (/^\w+:\s/m.test(t) && !/^\w+\s*=\s/m.test(t)) return 'config.yaml'
  return 'config.toml'
}

async function doParse() {
  parsing.value = true
  parsedErr.value = ''
  try {
    const payload = source.value === 'url' ? { url: url.value }
      : source.value === 'upload' ? { filename: filename.value, content: content.value }
      : { filename: guessName(content.value), content: content.value }
    parsed.value = await parseConfig(payload)
    checks.value = parsed.value.checks
    if (!parsed.value) { notify('error', '解析失败', '请修正内容后再试'); return }
    form.name = parsed.value.staged.filename.replace(/\.[^.]+$/, '')
    step.value = 2
  } catch (err) {
    ;(window as unknown as Record<string, unknown>).__lastParseErr =
      { name: (err as Error)?.name, msg: String((err as Error)?.message).slice(0, 160),
        status: (err as { response?: { status?: number } })?.response?.status,
        stack: String((err as Error)?.stack).split('\n').slice(0, 3) }
    const bf = err as BizFail
    notify('error', `解析失败（${bf.msgCode ?? '网络'}）`, String((bf.data as { detail?: string })?.detail ?? ''))
  } finally {
    parsing.value = false
  }
}

async function doCreate() {
  creating.value = true
  try {
    const r = await request<{ configId: number; versionNo: number; instanceId: number | null; instanceName?: string }>({
      url: 'configs/', method: 'POST',
      data: { staged: parsed.value!.staged, name: form.name, instanceName: form.instanceName,
              binaryId: form.binaryId || undefined, runMode: form.runMode, enabled: form.enabled,
              createInstance: true, tags: form.tags.split(/[,，]/).map(s => s.trim()).filter(Boolean),
              source: source.value === 'url' ? 'url' : source.value === 'upload' ? 'upload' : 'paste' },
      silent: true,
    })
    result.value = { configName: form.name, versionNo: r.versionNo, instanceName: form.instanceName || form.name, enabled: form.enabled }
    step.value = 4
    notify('success', '导入完成', `${form.name}（v${r.versionNo}）已入库`)
  } catch (err) {
    const bf = err as BizFail
    const data = bf.data as { checks?: CheckItem[]; detail?: string } | undefined
    if (data?.checks) checks.value = data.checks
    notify('error', `导入被拒绝（${bf.msgCode}）`, data?.detail ?? '')
    step.value = 2
  } finally {
    creating.value = false
  }
}

function restart() {
  step.value = 1; content.value = ''; parsed.value = null; result.value = null; filename.value = ''; bytes.value = 0
}

onMounted(async () => { binaries.value = await listBinaries().catch(() => []) })
</script>
