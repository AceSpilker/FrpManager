<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">配置文件</h1>
        <p class="page-desc">每份配置的原件、版本与校验结果。原件只读，永不修改。</p></div></div>
      <div class="page-actions">
        <button class="btn" @click="load">刷新</button>
        <button class="btn btn-primary" @click="$router.push('/import')"><Icon name="upload" />导入配置</button>
      </div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <section class="card list-card">
      <div class="tabs">
        <div v-for="t in tabs" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="tab = t.key">
          {{ t.label }}<span class="cnt" :class="{ danger: t.key === 'invalid' }">{{ count(t.key) }}</span>
        </div>
      </div>
      <div class="toolbar bordered">
        <div class="input w-md"><Icon name="search" /><input v-model="q" placeholder="搜索文件名、短码、导入人…" /></div>
        <select v-model="fmt" class="fselect" style="width:130px;height:34px">
          <option value="">全部格式</option><option value="toml">TOML</option><option value="ini">INI</option>
          <option value="yaml">YAML</option><option value="json">JSON</option>
        </select>
        <span style="margin-left:auto" class="muted">{{ filtered.length }} 份</span>
      </div>
      <div class="list-scroll">
        <div v-if="!filtered.length" class="tbl-empty"><Icon name="inbox" /><div>没有匹配的配置文件。点右上角「导入配置」添加。</div></div>
        <div v-else class="tbl-wrap"><table class="tbl">
          <thead><tr>
            <th>名称</th><th>格式</th><th>版本</th><th>隧道数</th><th class="col-lg">关联实例</th>
            <th class="col-lg">节点</th><th>状态</th><th class="col-xl">SHA-256</th><th class="col-xl">更新</th><th style="width:150px">操作</th>
          </tr></thead>
          <tbody>
            <tr v-for="r in paged" :key="r.id" class="clickable" @click="$router.push(`/configs/${r.id}`)">
              <td><b class="mono">{{ r.name }}</b><div class="sub muted mono">sha256 {{ r.sha256 }}…</div></td>
              <td><span class="tag tag-mono">{{ r.format.toUpperCase() }}</span></td>
              <td><b class="num">v{{ r.versionNo }}</b><div class="sub muted">{{ r.updated }}</div></td>
              <td class="num">{{ r.tunnels }}</td>
              <td class="col-lg">{{ r.instanceName ?? '—' }}</td>
              <td class="col-lg">{{ r.nodeName ?? '—' }}</td>
              <td>
                <span class="pill" :class="'pill-' + statusPill[r.status]"><span class="dot" />{{ statusText[r.status] || r.status }}</span>
                <span v-if="r.drift" class="tag tag-amber" title="原件与版本记录的哈希不一致">原件变动</span>
              </td>
              <td class="col-xl mono muted">{{ r.sha256 }}…</td>
              <td class="col-xl muted">{{ r.updated }}</td>
              <td>
                <div class="actions">
                  <button class="btn btn-xs btn-ghost" @click.stop="$router.push(`/configs/${r.id}`)"><Icon name="eye" />查看</button>
                  <button class="btn btn-xs btn-ghost" @click.stop="rescan(r)"><Icon name="scan-check" />核对</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table></div>
      </div>
      <div v-if="pages > 1" class="pager">
        <span>共 {{ filtered.length }} 条 · 每页 {{ size }} 条</span><span class="spacer" />
        <button class="pg" :class="{ dis: page === 1 }" @click="page--"><Icon name="chevron-left" /></button>
        <button v-for="n in pages" :key="n" class="pg" :class="{ active: n === page }" @click="page = n">{{ n }}</button>
        <button class="pg" :class="{ dis: page === pages }" @click="page++"><Icon name="chevron-right" /></button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import Icon from '@/components/Icon.vue'
import { listConfigs, rescanConfig, type ConfigRow } from '@/api/frp'
import { notify } from '@/utils/toast'

const rows = ref<ConfigRow[]>([])
const tab = ref('ALL')
const q = ref('')
const fmt = ref('')
const page = ref(1)
const size = 10
const loading = ref(false)

const tabs = [
  { key: 'ALL', label: '全部' }, { key: 'active', label: '使用中' }, { key: 'draft', label: '草稿' },
  { key: 'archived', label: '已归档' }, { key: 'invalid', label: '校验失败' },
]
const statusText: Record<string, string> = { active: '使用中', draft: '草稿', archived: '已归档', invalid: '校验失败' }
const statusPill: Record<string, string> = { active: 'green', draft: 'blue', archived: 'gray', invalid: 'red' }

const filtered = computed(() => rows.value.filter(r =>
  (tab.value === 'ALL' || r.status === tab.value) &&
  (!fmt.value || r.format === fmt.value) &&
  (!q.value || (r.name + r.sha256 + (r.by ?? '')).toLowerCase().includes(q.value.toLowerCase()))))
const pages = computed(() => Math.max(1, Math.ceil(filtered.value.length / size)))
const paged = computed(() => filtered.value.slice((page.value - 1) * size, page.value * size))
const count = (key: string) => key === 'ALL' ? rows.value.length : rows.value.filter(r => r.status === key).length

async function rescan(r: ConfigRow) {
  const res = await rescanConfig(r.id)
  r.drift = res.drift
  notify[res.drift ? 'warning' : 'success'](res.drift ? `发现原件变动（${res.checkedAt} 巡检）` : `核对一致 · ${res.checkedAt}`)
}

async function load() {
  loading.value = true
  try { rows.value = await listConfigs() } finally { loading.value = false }
}
onMounted(load)
</script>
