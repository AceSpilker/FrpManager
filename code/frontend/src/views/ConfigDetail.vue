<template>
  <div v-if="cfg">
    <div class="pg-head">
      <div class="back-link" @click="$router.push('/configs')"><Icon name="arrow-left" />返回列表</div>
      <div class="page-head">
        <div><div style="min-width:0"><h1 class="page-title">{{ cfg.name }}
          <span class="pill" :class="'pill-' + statusPill[cfg.status]"><span class="dot" />{{ statusText[cfg.status] || cfg.status }}</span>
          <span v-if="cfg.drift" class="tag tag-amber">原件变动</span></h1>
          <p class="page-desc">{{ cfg.format.toUpperCase() }} · v{{ cfg.currentVersion }} · 节点 {{ cfg.nodeName ?? '—' }}</p>
        </div></div>
        <div class="page-actions">
          <button class="btn" @click="rescan"><Icon name="scan-check" />重新核对</button>
          <button class="btn" @click="doVerify" :disabled="verifying">{{ verifying ? '校验中…' : '程序校验' }}</button>
          <button class="btn" :disabled="!cfg.instance" @click="apply(cfg.currentVersion!)">应用到实例</button>
        </div>
      </div>
    </div>
    <div class="pg-body lay-1">
      <div class="notice" :class="verifyResult?.pass ? 'success' : 'danger'" v-if="verifyResult">
        <Icon :name="verifyResult.pass ? 'check-circle' : 'alert-circle'" />
        <div><b>frpc verify {{ verifyResult.pass ? '通过' : '未通过' }}（{{ verifyResult.binary }} · 校验{{ verifyResult.target }}）</b>
          <div class="mono" style="white-space: pre-wrap">{{ verifyResult.output.slice(0, 300) }}</div></div>
      </div>
      <div class="notice warn" v-if="cfg.drift"><Icon name="alert-triangle" />
        <div><b>检测到原件变动</b><div>每日巡检（{{ cfg.checkedAt ?? '—' }}）发现数据目录里的文件与版本记录的哈希不一致。请确认改动来源：把当前文件作为新版本重新导入，或恢复原文件后重新核对。</div></div>
      </div>
      <div class="tabs">
        <div v-for="t in tabsDef" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="tab = t.key">{{ t.label }}</div>
      </div>
      <div class="card"><div class="card-body" style="overflow:auto">
        <div v-if="tab === 'raw'" style="display:grid;gap:10px">
          <div style="display:flex;gap:10px;align-items:center" v-if="canReveal">
            <span class="cbx" :class="{ on: reveal }" @click="reveal = !reveal; loadRaw()"><Icon name="check" /></span>
            <span class="muted" style="font-size:12.5px">显示明文（需要 frp:config:reveal 权限，每次显示写入审计）</span>
          </div>
          <div class="codebox">
            <div class="codebox-head">
              <span class="dots"><i style="background:#ff5f57" /><i style="background:#febc2e" /><i style="background:#28c840" /></span>
              <b class="mono">v{{ cfg.currentVersion }}/original.{{ cfg.format }}</b>
              <span class="chips" style="margin-left:6px"><span class="tag tag-mono">{{ masked ? '已打码' : '明文' }}</span></span>
            </div>
            <pre class="codebox-body">{{ raw }}</pre>
          </div>
        </div>
        <div v-else-if="tab === 'derived'">
          <div v-if="der?.text">
            <div class="chips" style="margin-bottom:10px">
              <span class="tag tag-cyan">叠加 {{ der.addCount }} 行</span>
              <span class="tag tag-green">不变量校验通过</span>
              <span class="muted" style="font-size:12px">差异只会出现在 [webServer] 与 [log] 两组本地键。</span>
            </div>
            <div class="codebox"><div class="codebox-head">
              <span class="dots"><i style="background:#ff5f57" /><i style="background:#febc2e" /><i style="background:#28c840" /></span>
              <b class="mono">v{{ cfg.currentVersion }}/derived.toml</b></div>
              <pre class="codebox-body">{{ der.text }}</pre></div>
          </div>
          <div class="empty" v-else><Icon name="inbox" /><b>暂无派生配置</b><div>{{ derReason(der?.reason) }}</div></div>
        </div>
        <div v-else-if="tab === 'diff'">
          <div class="codebox"><div class="codebox-head">
            <span class="dots"><i style="background:#ff5f57" /><i style="background:#febc2e" /><i style="background:#28c840" /></span>
            <b class="mono">原件 ↔ 派生配置</b>
            <span class="chips" style="margin-left:6px">
              <span class="tag tag-green">+ {{ der?.addCount ?? 0 }} 行</span>
              <span class="tag tag-red">- {{ der?.delCount ?? 0 }} 行</span>
              <span class="tag tag-mono">注释行不参与服务端比对</span></span></div>
            <pre class="codebox-body"><span v-for="(l, i) in der?.diffLines ?? []" :key="i" class="cl" :class="'cl-' + l.kind"><span class="cl-no"> </span><span class="cl-sig">{{ l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ' }}</span><span class="cl-tx">{{ l.text }}</span></span></pre></div>
        </div>
        <table class="tbl" v-else>
          <thead><tr><th>版本</th><th>SHA-256</th><th>隧道数</th><th>来源</th><th>时间</th><th>导入人</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="v in cfg.versions" :key="v.no">
              <td><b class="num">v{{ v.no }}</b><span v-if="v.drift" class="tag tag-amber" style="margin-left:6px">原件变动</span></td>
              <td class="mono muted">{{ v.sha256 }}…</td><td class="num">{{ v.tunnels }}</td><td>{{ v.source }}</td>
              <td class="muted">{{ v.time }}</td><td>{{ v.by }}</td>
              <td><button v-if="v.no !== cfg.currentVersion" class="btn btn-xs btn-ghost" @click="apply(v.no)">回滚到此版本</button>
                  <span v-else class="tag tag-gray">当前</span></td>
            </tr>
          </tbody>
        </table>
      </div></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import Icon from '@/components/Icon.vue'
import { applyConfig, configDetail, derivedText, rawText, rescanConfig, verifyConfig, type ConfigDetail as Detail } from '@/api/frp'
import { BizFail } from '@/utils/request'
import { notify } from '@/utils/toast'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const store = useUserStore()
const cfg = ref<Detail | null>(null)
const tab = ref('raw')
const raw = ref('')
const masked = ref(true)
const reveal = ref(false)
const der = ref<{ text: string | null; reason?: string; diffLines?: { kind: string; text: string }[]; addCount?: number; delCount?: number } | null>(null)
const canReveal = computed(() => store.info?.perms?.includes('frp:config:reveal') ?? false)
const verifying = ref(false)
const verifyResult = ref<{ pass: boolean; binary: string; target: string; output: string } | null>(null)

async function doVerify() {
  if (!cfg.value?.currentVersion) return
  verifying.value = true
  try {
    verifyResult.value = await verifyConfig(cfg.value.id, cfg.value.currentVersion)
    notify(verifyResult.value.pass ? 'success' : 'error',
      `frpc verify ${verifyResult.value.pass ? '通过' : '未通过'}（v${cfg.value.currentVersion}）`,
      verifyResult.value.output.slice(0, 120))
  } catch (err) {
    const bf = err as BizFail
    const detail = (bf.data as { detail?: string } | undefined)?.detail
    notify('warn', `程序校验未执行（${bf.msgCode}）`, detail ?? '')
  } finally {
    verifying.value = false
  }
}
const tabsDef = [{ key: 'raw', label: '原始文件' }, { key: 'derived', label: '派生配置' }, { key: 'diff', label: '差异对比' }, { key: 'hist', label: '版本历史' }]
const statusText: Record<string, string> = { active: '使用中', draft: '草稿', archived: '已归档', invalid: '校验失败' }
const statusPill: Record<string, string> = { active: 'green', draft: 'blue', archived: 'gray', invalid: 'red' }

async function loadAll() {
  const id = route.params.id as string
  cfg.value = await configDetail(id)
  if (cfg.value.currentVersion) {
    const r = await rawText(id, cfg.value.currentVersion, reveal.value)
    raw.value = r.text; masked.value = r.masked
    der.value = await derivedText(id, cfg.value.currentVersion)
  }
}
async function loadRaw() {
  if (cfg.value?.currentVersion) raw.value = (await rawText(cfg.value.id, cfg.value.currentVersion, reveal.value)).text
}
async function rescan() {
  if (!cfg.value) return
  const r = await rescanConfig(cfg.value.id)
  cfg.value.drift = r.drift; cfg.value.checkedAt = r.checkedAt
  notify[r.drift ? 'warn' : 'success'](r.drift ? '发现原件变动' : `核对一致 · ${r.checkedAt}`)
}
async function apply(versionNo: number) {
  if (!cfg.value) return
  const r = await applyConfig(cfg.value.id, { versionNo, strategy: 'restart' })
  notify('success', `已应用 v${r.versionNo}（${r.tunnels} 条隧道）`)
  await loadAll()
}
const derReason = (r?: string) => r === 'native' ? '该实例使用原生模式：原件直接交给 frpc，没有派生配置' : '未关联实例，暂无派生配置'

onMounted(loadAll)
watch(() => route.params.id, loadAll)
</script>

<style scoped>
.codebox-body { max-height: 58vh; overflow: auto; }
.cl { display: block; }
</style>
