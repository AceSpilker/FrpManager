<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">系统设置</h1>
        <p class="page-desc">本地引擎、监控、通知与安全的默认值；基座接入的凭据只存在于环境变量。</p></div></div>
      <div class="page-actions">
        <button class="btn" @click="save" :disabled="saving">{{ saving ? '保存中…' : '保存修改' }}</button>
      </div>
    </div>
  </div>
  <div class="pg-body lay-nav">
    <div class="card" style="width:200px"><div class="card-body" style="padding:8px">
      <div v-for="g in groups" :key="g.key" class="mi" :class="{ active: group === g.key }"
           style="padding:9px 12px;border-radius:8px;cursor:pointer" @click="switchGroup(g.key)">
        <b style="font-size:13px">{{ g.label }}</b>
      </div>
    </div></div>

    <div class="card"><div class="card-body" style="max-width:720px">
      <div class="notice info" v-if="group === 'prism'" style="margin-bottom:12px">
        <Icon name="info" />
        <div><b>基座凭据只存在于环境变量</b>
          <div>在部署环境设置 PRISM_OPEN_BASE_URL / PRISM_OPEN_APP_KEY / PRISM_OPEN_APP_SECRET 后重启生效；本页仅展示当前生效值。应用 Secret 需先在基座（Prism）登记本应用后获得。</div></div>
      </div>
      <template v-for="row in rows" :key="row.key">
        <div class="field">
          <label>{{ row.name }} <span class="mono muted" style="font-weight:400">{{ row.key }}</span></label>
          <div v-if="row.kind === 'readonly'" class="mono" style="font-size:13px;padding:7px 0">{{ row.value }}</div>
          <select v-else-if="row.kind === 'bool'" class="fselect" :value="String(row.value)" @change="setValue(row, $event)">
            <option value="true">开</option><option value="false">关</option>
          </select>
          <input v-else-if="row.kind === 'int'" class="finput" type="number" :value="row.value" @change="setValue(row, $event)" />
          <input v-else class="finput" :value="row.value" @change="setValue(row, $event)" />
        </div>
      </template>
      <p class="muted" style="font-size:12.5px">{{ group === 'prism' ? '本组为只读展示，修改请调整部署环境变量。' : '保存后立即生效；涉及间隔的项由 engine 下轮循环读取。' }}</p>
    </div></div>

    <!-- 通知渠道（通知分组下） -->
    <div class="card" style="margin-top:14px" v-if="group === 'notify'"><div class="card-body">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <h3 class="card-title" style="margin:0"><Icon name="bell" />通知渠道</h3>
        <button class="btn btn-xs btn-primary" @click="newChannel"><Icon name="plus" />新建渠道</button>
      </div>
      <table class="tbl" v-if="channels.length">
        <thead><tr><th>名称</th><th>类型</th><th>状态</th><th style="width:190px">操作</th></tr></thead>
        <tbody>
          <tr v-for="c in channels" :key="c.id">
            <td><b>{{ c.name }}</b></td>
            <td><span class="tag tag-mono">{{ c.type }}</span></td>
            <td><span class="pill" :class="c.enabled ? 'pill-green' : 'pill-gray'"><span class="dot" />{{ c.enabled ? '启用' : '停用' }}</span></td>
            <td><div class="actions">
              <button class="btn btn-xs btn-ghost" @click="testChannel(c)">发送测试</button>
              <button class="btn btn-xs btn-danger" @click="delChannel(c)">删除</button>
            </div></td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted" style="font-size:12.5px">还没有渠道。新建一个 Webhook 渠道即可接收告警通知。</p>
      <p class="muted" style="font-size:12px;margin-top:8px"><Icon name="info" /> 告警通知投递与静默匹配在 M3 评估器中生效；渠道配置保存在 fm_notify_channel。</p>
    </div></div>

    <!-- 新建渠道弹层 -->
    <div v-if="creating" class="modal-wrap" @mousedown.self="creating = null">
      <div class="modal w-md">
        <div class="modal-head"><div style="flex:1"><div class="modal-title">新建通知渠道</div></div>
          <button class="x-btn" @click="creating = null"><Icon name="x" /></button></div>
        <div class="modal-body">
          <div class="form-grid">
            <div class="field"><label>名称 <span class="req">*</span></label><input v-model="nc.name" class="finput" placeholder="如 运维 Webhook" /></div>
            <div class="field"><label>类型</label>
              <select v-model="nc.type" class="fselect">
                <option value="webhook">Webhook（自定义 JSON POST）</option>
                <option value="email">邮件（SMTP）</option>
                <option value="wecom">企业微信机器人</option>
                <option value="dingtalk">钉钉机器人</option></select></div>
            <template v-if="nc.type !== 'email'">
              <div class="field full"><label>Webhook 地址</label><input v-model="nc.url" class="finput mono" placeholder="https://…" /></div>
            </template>
            <template v-else>
              <div class="field"><label>SMTP 服务器</label><input v-model="nc.host" class="finput mono" placeholder="smtp.example.com" /></div>
              <div class="field"><label>端口（465 = SSL）</label><input v-model.number="nc.port" class="finput" type="number" /></div>
              <div class="field"><label>账号</label><input v-model="nc.username" class="finput mono" /></div>
              <div class="field"><label>密码 / 授权码</label><input v-model="nc.password" class="finput" type="password" /></div>
              <div class="field full"><label>收件人（逗号分隔）</label><input v-model="nc.to" class="finput mono" placeholder="ops@example.com" /></div>
            </template>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn" @click="creating = null">取消</button>
          <button class="btn btn-primary" @click="saveChannel">创建</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'

import Icon from '@/components/Icon.vue'
import { request } from '@/utils/request'

const groups = [
  { key: 'common', label: '常规' }, { key: 'engine', label: '引擎' },
  { key: 'monitor', label: '监控' }, { key: 'notify', label: '通知' },
  { key: 'security', label: '安全' }, { key: 'binary', label: '程序库' },
  { key: 'prism', label: '基座接入' },
]
const group = ref('common')
const rows = ref<{ key: string; value: any; kind: string; name: string }[]>([])
const channels = ref<any[]>([])
const saving = ref(false)
const creating = ref(false)
const nc = reactive({ name: '', type: 'webhook', url: '', host: '', port: 465, username: '', password: '', to: '' })
const dirty = ref<Record<string, any>>({})

function ncConfig() {
  return nc.type === 'email'
    ? { host: nc.host, port: nc.port, username: nc.username, password: nc.password, to: nc.to }
    : { url: nc.url }
}

function setValue(row: any, ev: Event) {
  let v: any = (ev.target as HTMLInputElement).value
  if (row.kind === 'int') v = parseInt(v, 10)
  if (row.kind === 'bool') v = v === 'true'
  dirty.value[row.key] = v
  row.value = row.kind === 'bool' ? v : v
}

async function load() {
  rows.value = await request({ url: 'settings/', method: 'GET', params: { group: group.value } })
  if (group.value === 'notify') channels.value = await request({ url: 'notifications/', method: 'GET' })
}

function switchGroup(key: string) { group.value = key; load() }

async function save() {
  const items = Object.entries(dirty.value).map(([key, value]) => ({ key, value }))
  if (!items.length) { ElMessage.info('没有修改'); return }
  saving.value = true
  await request({ url: 'settings/', method: 'PATCH', data: { items } })
  saving.value = false
  dirty.value = {}
  ElMessage.success(`已保存 ${items.length} 项设置`)
}

async function newChannel() {
  Object.assign(nc, { name: '', type: 'webhook', url: '', host: '', port: 465, username: '', password: '', to: '' })
  creating.value = true
}
async function saveChannel() {
  if (!nc.name.trim()) { ElMessage.warning('请填写名称'); return }
  await request({ url: 'notifications/', method: 'POST', data: { name: nc.name, type: nc.type, config: ncConfig() } })
  creating.value = null
  ElMessage.success('渠道已创建')
  await load()
}
async function testChannel(c: any) {
  const r = await request<{ ok: boolean; error: string }>({ url: `notifications/${c.id}/test/`, method: 'POST' }).catch(() => null)
  if (!r) return
  if (r.ok) ElMessage.success('测试消息已发送')
  else ElMessage.error(`发送失败：${r.error}`)
}
async function delChannel(c: any) {
  await request({ url: `notifications/${c.id}/`, method: 'DELETE' })
  ElMessage.success('已删除')
  await load()
}

onMounted(load)
</script>
