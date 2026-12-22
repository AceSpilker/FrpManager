import { request } from '@/utils/request'
import type { Envelope } from '@/types/api'

export interface CheckItem { key: string; level: 'pass' | 'warn' | 'fail' | 'info'; msg: string }
export interface ParsedTunnel { kind: string; name: string; fullName: string; type: string; local: string; remote: string }
export interface ParseResult {
  checks: CheckItem[]
  format: string
  common: Record<string, unknown>
  tunnels: ParsedTunnel[]
  identityNames: string[]
  staged: { filename: string; contentBase64: string }
}

export const parseConfig = (payload: { filename: string; content?: string; contentBase64?: string; url?: string; probes?: boolean }) =>
  request<ParseResult>({ url: 'configs/parse/', method: 'POST', data: payload, silent: true })

export const createConfig = (payload: Record<string, unknown>) =>
  request<{ configId: number; versionNo: number; instanceId: number | null; checks: CheckItem[] }>({
    url: 'configs/', method: 'POST', data: payload, silent: true,
  })

export interface ConfigRow {
  id: number; name: string; format: string; versionNo: number | null; sha256: string
  tunnels: number; instanceName: string | null; nodeName: string | null
  status: string; drift: boolean; updated: string; by: string
}
export const listConfigs = () => request<ConfigRow[]>({ url: 'configs/', method: 'GET' })

export interface ConfigVersionRow { no: number; sha256: string; size: number; source: string; tunnels: number; drift: boolean; time: string; by: string }
export interface ConfigDetail {
  id: number; name: string; format: string; status: string; nodeName: string | null
  currentVersion: number | null; versions: ConfigVersionRow[]
  instance: { id: number; name: string; runMode: string } | null
  checkedAt: string | null; drift: boolean
}
export const configDetail = (id: number | string) => request<ConfigDetail>({ url: `configs/${id}/`, method: 'GET' })

export const rawText = (id: number | string, vid: number, reveal = false) =>
  request<{ text: string; masked: boolean; sha256: string; format: string }>({
    url: `configs/${id}/versions/${vid}/raw/`, method: 'GET', params: reveal ? { reveal: 1 } : {},
  })

export const derivedText = (id: number | string, vid: number) =>
  request<{ text: string | null; reason?: string; diffLines?: { kind: string; text: string }[]; addCount?: number; delCount?: number }>({
    url: `configs/${id}/versions/${vid}/derived/`, method: 'GET',
  })

export const diffConfig = (id: number | string, from?: number, to?: number) =>
  request<{ from: number; to: number; lines: { kind: string; text: string }[] }>({
    url: `configs/${id}/diff/`, method: 'GET', params: { from, to },
  })

export const rescanConfig = (id: number | string) =>
  request<{ drift: boolean; checkedAt: string }>({ url: `configs/${id}/rescan/`, method: 'POST' })

export const applyConfig = (id: number | string, payload: { versionNo: number; strategy: string }) =>
  request<{ instanceId: number; versionNo: number; tunnels: number }>({ url: `configs/${id}/apply/`, method: 'POST', data: payload })

export interface InstanceRow {
  id: number; name: string; state: string; loginState: string; enabled: boolean
  runMode: string; rev: number; configName: string | null; nodeName: string | null
  tunnelsTotal: number; tunnelsOnline: number; binaryVersion: string | null
}
export const listInstances = () => request<InstanceRow[]>({ url: 'instances/', method: 'GET' })
export const instanceStatus = (id: number | string) =>
  request<{ id: number; state: string; loginState: string; enabled: boolean; pid: number | null
            runMode: string; restartCount: number; tunnels: { id: number; name: string; fullName: string
            type: string; status: string; local: string; remote: string }[] }>({
    url: `instances/${id}/status/`, method: 'GET',
  })
export const instanceEvents = (id: number | string) =>
  request<{ time: string; level: string; kind: string; code: string; msg: string }[]>({
    url: `instances/${id}/events/`, method: 'GET',
  })
export const reloadInstance = (id: number | string) =>
  request<{ reloaded: boolean; tunnels: number }>({ url: `instances/${id}/reload/`, method: 'POST' })
export const startInstance = (id: number) => request<unknown>({ url: `instances/${id}/start/`, method: 'POST', silent: true })
export const stopInstance = (id: number) => request<unknown>({ url: `instances/${id}/stop/`, method: 'POST', silent: true })

export interface BinaryRow {
  id: number; version: string; platform: string; arch: string; source: string; provider: string
  size: number; sha256: string; status: string; isDefault: boolean; used: number; time: string
}
export const listBinaries = () => request<BinaryRow[]>({ url: 'binaries/', method: 'GET' })
export const uploadBinary = (formData: FormData) =>
  request<{ id: number; version: string; sha256: string }>({ url: 'binaries/upload/', method: 'POST', data: formData })
export const setDefaultBinary = (id: number) =>
  request<{ id: number; version: string }>({ url: `binaries/${id}/set-default/`, method: 'POST' })

export interface DownloadTask { status: 'running' | 'success' | 'failed'; step: string; pct: number; version?: string; binaryId?: number; error?: string }
export const downloadBinary = (payload: { version: string; platform: string; arch: string; mirror?: string; setDefault?: boolean }) =>
  request<{ taskId: string }>({ url: 'binaries/download/', method: 'POST', data: payload, silent: true })
export const binaryTask = (taskId: string) =>
  request<DownloadTask>({ url: `binaries/task/${taskId}/`, method: 'GET' })
export const binaryVerify = (id: number) =>
  request<{ id: number; shaOk: boolean; version: string | null; status: string }>({ url: `binaries/${id}/verify/`, method: 'POST' })
export const binaryDelete = (id: number) =>
  request<{ id: number; deleted: boolean }>({ url: `binaries/${id}/delete/`, method: 'POST' })
export const checkUpdate = () =>
  request<{ version: string; publishedAt: string; checkedAt: string }>({ url: 'binaries/check-update/', method: 'POST' })
export const verifyConfig = (configId: number | string, vid: number, binaryId?: number) =>
  request<{ pass: boolean; binary: string; target: string; output: string }>({
    url: `configs/${configId}/versions/${vid}/verify/`, method: 'POST', data: binaryId ? { binaryId } : {}, silent: true,
  })

export type { Envelope }

export interface TunnelRow {
  id: number; name: string; fullName: string; kind: string; type: string
  status: string; statusErr: string; local: string; remote: string; subdomain: string
  domains: string[]; instanceId: number | null; instanceName: string; instanceState: string | null
  nodeName: string; enabled: boolean
  health?: { localPortOpen?: boolean | null; nodeUp?: boolean | null; publicOk?: boolean | null; checkedAt?: string; publicCheckedAt?: string }
}
export const listTunnels = () => request<TunnelRow[]>({ url: 'tunnels/', method: 'GET' })
export const probeTunnel = (id: number) =>
  request<{ localPortOpen: boolean | null; nodeUp: boolean | null; checkedAt: string }>({
    url: `tunnels/${id}/probe/`, method: 'POST',
  })
export const instanceLogs = (id: number, lines = 200) =>
  request<{ lines: string[]; exists: boolean }>({ url: `instances/${id}/logs/`, method: 'GET', params: { lines } })
export const instanceDetailApi = (id: number) => request<Record<string, unknown>>({ url: `instances/${id}/detail/`, method: 'GET' })

export interface Overview {
  instances: { total: number; running: number; enabled: number; trouble: number }
  tunnels: { total: number; online: number; bad: number }
  nodes: { total: number; reachable: number }
  alerts: { firing: number; critical: number }
  driftConfigs: number
  frpcDefault: string | null
  frpcLatest: { version: string; publishedAt: string } | null
  engine: string
}
export const monitorOverview = () => request<Overview>({ url: 'monitor/overview/', method: 'GET' })

export interface EngineStatus { alive: boolean; hbAt: string | null; pid: number | null; alertsFiring: number }
export const engineStatus = () => request<EngineStatus>({ url: 'engine/status/', method: 'GET', silent: true })

export const monitorSeries = (q: { target_type?: string; target_id?: number | string; metric?: string; hours?: number }) =>
  request<{ points: { t: string; v: number }[] }>({ url: 'monitor/series/', method: 'GET', params: q, silent: true })

export interface EventRow { id: number; time: string; level: string; kind: string; code: string; instance: string; msg: string }
export const monitorEvents = () => request<EventRow[]>({ url: 'monitor/events/', method: 'GET', silent: true })

export interface NodeRow {
  id: number; name: string; host: string; port: number; providerType: string; providerName: string
  region: string; tls: boolean; status: string; latencyMs: number | null; instances: number; tunnels: number
  expireAt: string | null; series: { ok: boolean; ms: number; t: string }[]
}
export const listNodes = () => request<NodeRow[]>({ url: 'nodes/', method: 'GET', silent: true })

export interface AlertEventRow {
  id: number; severity: string; state: string; title: string; detail: string; target: string
  rule: string; since: string; last: string; notify: number; ackBy: string; ackNote: string
}
export const alertEvents = () => request<AlertEventRow[]>({ url: 'alerts/events/', method: 'GET', silent: true })
export const ackAlert = (id: number) => request({ url: `alerts/events/${id}/ack/`, method: 'POST', data: { note: '' }, silent: true })

export const auditOperations = () =>
  request<{ id: number; time: string; user: string; module: string; action: string; ok: boolean; ip: string; traceId: string }[]>({
    url: 'audit/operations/', method: 'GET' })
export const auditLogins = () =>
  request<{ id: number; time: string; user: string; way: string; ok: boolean; code: string; ip: string }[]>({
    url: 'audit/logins/', method: 'GET' })

export interface MemberRow {
  id: number; username: string; nickname: string; dept: string; roles: string[]
  viaPrism: boolean; status: boolean; lastLogin: string
}
export const listMembers = () => request<MemberRow[]>({ url: 'members/', method: 'GET' })
export const setMemberRoles = (id: number, roles: string[]) =>
  request<{ id: number; roles: string[] }>({ url: `members/${id}/roles/`, method: 'POST', data: { roles } })
