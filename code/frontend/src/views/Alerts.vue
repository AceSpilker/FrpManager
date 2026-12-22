<template>
  <div class="pg-head">
    <div class="page-head">
      <div><div style="min-width:0"><h1 class="page-title">告警</h1>
        <p class="page-desc">触发即写事件；确认只记录、不停止通知；恢复由系统自动判定。</p></div></div>
    </div>
  </div>
  <div class="pg-body lay-1">
    <div class="tabs">
      <div v-for="t in tabsDef" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="tab = t.key; load()">
        {{ t.label }}<span class="cnt">{{ counts[t.key] ?? 0 }}</span>
      </div>
    </div>
    <div class="card"><div class="card-body" style="overflow:auto">
      <table class="tbl" v-if="tab === 'events'">
        <thead><tr><th>级别</th><th>标题</th><th>对象</th><th>规则</th><th>触发</th><th>状态</th><th style="width:160px">操作</th></tr></thead>
        <tbody>
          <tr v-for="e in events" :key="e.id">
            <td><span class="pill" :class="e.severity === 'critical' ? 'pill-red' : e.severity === 'warn' ? 'pill-amber' : 'pill-blue'"><span class="dot" />{{ sevText[e.severity] }}</span></td>
            <td><b>{{ e.title }}</b><div class="sub muted">{{ e.detail }}</div></td>
            <td class="mono">{{ e.target }}</td>
            <td><span class="tag tag-mono">{{ e.rule }}</span></td>
            <td class="muted">{{ e.since }}</td>
            <td><span class="pill" :class="'pill-' + statePill[e.state]"><span class="dot" />{{ stateText[e.state] }}</span></td>
            <td><div class="actions" v-if="e.state !== 'resolved'">
              <button class="btn btn-xs btn-ghost" @click="ack(e)">确认</button>
              <button class="btn btn-xs btn-ghost" @click="resolve(e)">恢复</button>
            </div></td>
          </tr>
        </tbody>
      </table>
      <table class="tbl" v-else-if="tab === 'rules'">
        <thead><tr><th>规则</th><th>级别</th><th>条件</th><th>状态</th><th style="width:90px">操作</th></tr></thead>
        <tbody>
          <tr v-for="r in rules" :key="r.code">
            <td><b>{{ r.name }}</b><div class="sub muted mono">{{ r.code }}</div></td>
            <td><span class="pill" :class="r.severity === 'critical' ? 'pill-red' : r.severity === 'warn' ? 'pill-amber' : 'pill-blue'"><span class="dot" />{{ sevText[r.severity] }}</span></td>
            <td>{{ r.desc }}</td>
            <td><span class="pill" :class="r.enabled ? 'pill-green' : 'pill-gray'"><span class="dot" />{{ r.enabled ? '启用' : '停用' }}</span></td>
            <td><span class="switch" :class="{ on: r.enabled }" @click="toggleRule(r)" /></td>
          </tr>
        </tbody>
      </table>
      <template v-else-if="tab === 'channels'">
        <div style="display:flex;justify-content:flex-end;margin-bottom:10px">
          <button class="btn btn-xs btn-primary" @click="newNc">新建渠道</button>
        </div>
        <table class="tbl" v-if="channels.length">
          <thead><tr><th>名称</th><th>类型</th><th>最近发送</th><th>状态</th><th style="width:180px">操作</th></tr></thead>
          <tbody>
            <tr v-for="c in channels" :key="c.id">
              <td><b>{{ c.name }}</b><div class="sub muted mono" v-if="c.type === 'email' && c.config && c.config.host">SMTP {{ c.config.host }} → {{ c.config.to }}</div>
                <div class="sub muted mono" v-else-if="c.config && c.config.url">{{ c.config.url }}</div></td>
              <td><span class="tag tag-mono">{{ c.type }}</span></td>
              <td class="muted">{{ c.lastSentAt ?? '—' }}</td>
              <td><span class="pill" :class="c.enabled ? 'pill-green' : 'pill-gray'"><span class="dot" />{{ c.enabled ? '启用' : '停用' }}</span></td>
              <td><div class="actions">
                <button class="btn btn-xs btn-ghost" @click="testCh(c)">发送测试</button>
                <button class="btn btn-xs btn-danger" @click="delCh(c)">删除</button>
              </div></td>
            </tr>
          </tbody>
        </table>
        <p v-else class="muted" style="font-size:12.5px">还没有渠道——在系统设置 › 通知 里新建 Webhook 渠道即可接收告警。</p>
      </template>
      <template v-else>
        <div style="display:flex;justify-content:flex-end;margin-bottom:10px">
          <button class="btn btn-xs btn-primary" @click="ns = { target: '', hours: 24, note: '' }; showNs = true">新建静默</button>
        </div>
        <table class="tbl" v-if="silences.length">
          <thead><tr><th>匹配对象</th><th>生效到</th><th>备注</th><th style="width:110px">操作</th></tr></thead>
          <tbody>
            <tr v-for="sl in silences" :key="sl.id">
              <td class="mono">{{ sl.match.target ? sl.match.target : '全部' }}</td>
              <td class="muted">{{ sl.until }}</td>
              <td class="muted">{{ sl.note }}</td>
              <td><button class="btn btn-xs btn-ghost" @click="delSil(sl)">提前结束</button></td>
            </tr>
          </tbody>
        </table>
        <p v-else class="muted" style="font-size:12.5px">当前没有静默规则。</p>
      </template>
    </div></div>

    <div v-if="showNc" class="modal-wrap" @mousedown.self="showNc = false">
      <div class="modal w-sm"><div class="modal-head"><div style="flex:1"><div class="modal-title">新建通知渠道</div></div>
        <button class="x-btn" @click="showNc = false"><Icon name="x" /></button></div>
        <div class="modal-body"><div class="field"><label>名称</label><input v-model="nc.name" class="finput" /></div>
          <div class="field"><label>类型</label><select v-model="nc.type" class="fselect">
            <option value="webhook">Webhook（自定义 JSON POST）</option>
            <option value="email">邮件（SMTP）</option>
            <option value="wecom">企业微信机器人</option>
            <option value="dingtalk">钉钉机器人</option></select></div>
          <template v-if="nc.type !== 'email'">
            <div class="field"><label>Webhook 地址</label><input v-model="nc.url" class="finput mono" placeholder="https://…" /></div>
          </template>
          <template v-else>
            <div class="field"><label>SMTP 服务器</label><input v-model="nc.host" class="finput mono" placeholder="smtp.example.com" /></div>
            <div class="field"><label>端口（465 = SSL）</label><input v-model.number="nc.port" class="finput" type="number" /></div>
            <div class="field"><label>账号</label><input v-model="nc.username" class="finput mono" placeholder="alert@example.com" /></div>
            <div class="field"><label>密码 / 授权码</label><input v-model="nc.password" class="finput" type="password" /></div>
            <div class="field"><label>收件人（逗号分隔）</label><input v-model="nc.to" class="finput mono" placeholder="ops@example.com, dev@example.com" /></div>
          </template></div>
        <div class="modal-foot"><button class="btn" @click="showNc = false">取消</button>
          <button class="btn btn-primary" @click="saveNc(); showNc = false">创建</button></div></div></div>

    <div v-if="showNs" class="modal-wrap" @mousedown.self="showNs = false">
      <div class="modal w-sm"><div class="modal-head"><div style="flex:1"><div class="modal-title">新建静默</div></div>
        <button class="x-btn" @click="showNs = false"><Icon name="x" /></button></div>
        <div class="modal-body">
          <div class="field"><label>匹配对象（实例名 / 隧道名，留空 = 全部）</label><input v-model="ns.target" class="finput" /></div>
          <div class="field"><label>时长（小时）</label><input v-model.number="ns.hours" class="finput" type="number" /></div>
          <div class="field"><label>备注</label><input v-model="ns.note" class="finput" /></div></div>
        <div class="modal-foot"><button class="btn" @click="showNs = false">取消</button>
          <button class="btn btn-primary" @click="saveNs(); showNs = false">创建静默</button></div></div></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'

import Icon from '@/components/Icon.vue'
import { request } from '@/utils/request'

const tab = ref('events')
const events = ref<any[]>([])
const rules = ref<any[]>([])
const silences = ref<any[]>([])
const tabsDef = [{ key: 'events', label: '告警事件' }, { key: 'rules', label: '规则' }, { key: 'channels', label: '通知渠道' }, { key: 'silences', label: '静默' }]
const sevText: Record<string, string> = { critical: '严重', warn: '警告', info: '提示' }
const stateText: Record<string, string> = { firing: '未处理', acknowledged: '已确认', resolved: '已恢复' }
const statePill: Record<string, string> = { firing: 'red', acknowledged: 'amber', resolved: 'gray' }
const channels = ref<any[]>([])
const showNc = ref(false)
const showNs = ref(false)
const nc = reactive({ name: '', type: 'webhook', url: '', host: '', port: 465, username: '', password: '', to: '' })
const newNc = () => { Object.assign(nc, { name: '', type: 'webhook', url: '', host: '', port: 465, username: '', password: '', to: '' }); showNc.value = true }
function ncConfig() {
  return nc.type === 'email'
    ? { host: nc.host, port: nc.port, username: nc.username, password: nc.password, to: nc.to }
    : { url: nc.url }
}
const ns = reactive({ target: '', hours: 24, note: '' })
const counts = computed(() => ({ events: events.value.length, rules: rules.value.length, channels: channels.value.length, silences: silences.value.length }))

async function load() {
  if (tab.value === 'events') events.value = await request({ url: 'alerts/events/', method: 'GET' })
  if (tab.value === 'rules') rules.value = await request({ url: 'alerts/rules/', method: 'GET' })
  if (tab.value === 'channels') channels.value = await request({ url: 'notifications/', method: 'GET' })
  if (tab.value === 'silences') silences.value = await request({ url: 'alerts/silences/', method: 'GET' })
}
async function testCh(c: any) {
  const r = await request({ url: `notifications/${c.id}/test/`, method: 'POST' }).catch(() => null)
  if (r && r.ok) ElMessage.success('测试消息已发送')
  else ElMessage.error(`发送失败：${r && r.error ? r.error : '网络'}`)
}
async function delCh(c: any) {
  await request({ url: `notifications/${c.id}/`, method: 'DELETE' })
  channels.value = channels.value.filter(x => x.id !== c.id)
  ElMessage.success('已删除')
}
async function delSil(sl: any) {
  await request({ url: `alerts/silences/${sl.id}/`, method: 'DELETE' })
  silences.value = silences.value.filter(x => x.id !== sl.id)
  ElMessage.success('静默已提前结束')
}
async function saveNc() {
  await request({ url: 'notifications/', method: 'POST', data: { name: nc.name, type: nc.type, config: ncConfig() } })
  ElMessage.success('渠道已创建')
  await load()
}
async function saveNs() {
  await request({ url: 'alerts/silences/', method: 'POST',
    data: { targetType: 'target', targetId: ns.target, hours: ns.hours, note: ns.note } })
  showNs.value = false
  ElMessage.success(`静默已创建（${ns.hours} 小时）`)
  await load()
}
async function ack(e: any) {
  await request({ url: `alerts/events/${e.id}/ack/`, method: 'POST', data: { note: '' } })
  ElMessage.success('已确认（不停止通知）')
  await load()
}
async function resolve(e: any) {
  await request({ url: `alerts/events/${e.id}/resolve/`, method: 'POST' })
  notify('info', '已标记恢复')
  await load()
}
async function toggleRule(r: any) {
  await request({ url: `alerts/rules/${r.code}/`, method: 'PATCH', data: { enabled: !r.enabled } })
  r.enabled = !r.enabled
  ElMessage.success(r.enabled ? '规则已启用' : '规则已停用')
}
onMounted(load)
</script>
