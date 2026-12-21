import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import { ElMessage } from 'element-plus'
import type { Envelope } from '@/types/api'

export const TOKEN_KEY = 'frpmgr.token'
export const REFRESH_KEY = 'frpmgr.refresh'

const http = axios.create({ baseURL: '/api/v1/', timeout: 15000 })

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

/** 401 时静默刷新一次再重试；失败则清票据回登录页 */
let refreshing: Promise<string | null> | null = null

async function refreshToken(): Promise<string | null> {
  const refresh = localStorage.getItem(REFRESH_KEY)
  if (!refresh) return null
  try {
    const { data } = await axios.post<Envelope<{ token: string; refreshToken: string }>>(
      '/api/v1/auth/refresh/',
      { refreshToken: refresh },
    )
    if (data.code !== 0) return null
    localStorage.setItem(TOKEN_KEY, data.data.token)
    localStorage.setItem(REFRESH_KEY, data.data.refreshToken)
    return data.data.token
  } catch {
    return null
  }
}

function toLogin() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_KEY)
  if (location.hash !== '#/login') location.hash = '#/login'
}

http.interceptors.response.use(
  (resp) => resp,
  async (err: AxiosError) => {
    const cfg = err.config as (AxiosRequestConfig & { _retried?: boolean; silent?: boolean }) | undefined
    if (err.response?.status === 401 && cfg && !cfg._retried && !String(cfg.url).includes('auth/')) {
      cfg._retried = true
      refreshing = refreshing ?? refreshToken()
      const token = await refreshing
      refreshing = null
      if (token) {
        cfg.headers = { ...(cfg.headers ?? {}), Authorization: `Bearer ${token}` }
        return http.request(cfg)
      }
      toLogin()
    }
    return Promise.reject(err)
  },
)

/** 业务请求：以 code === 0 判定成功；silent=true 时错误不弹 toast（登录页自己处理） */
export async function request<T>(config: AxiosRequestConfig & { silent?: boolean }): Promise<T> {
  try {
    const { data } = await http.request<Envelope<T>>(config)
    if (data.code !== 0) throw new BizFail(data.msgCode, data.code, data.data)
    return data.data
  } catch (err) {
    if (err instanceof BizFail) {
      if (!config.silent) ElMessage.error(`操作失败（${err.msgCode}）`)
      throw err
    }
    const status = (err as AxiosError).response?.status
    if (!config.silent && status !== 401) ElMessage.error('网络异常，请稍后重试')
    throw err
  }
}

export class BizFail extends Error {
  constructor(
    public msgCode: string,
    public code: number,
    public data: unknown,
  ) {
    super(msgCode)
  }
}

export default http
