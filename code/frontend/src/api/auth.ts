import { request } from '@/utils/request'
import type { LoginData, MenuGroup, UserInfo } from '@/types/api'

export function getCaptcha() {
  return request<{ key: string; image: string }>({ url: 'auth/captcha/', method: 'GET' })
}

export function login(payload: { userName: string; password: string; captchaKey: string; captchaCode: string }) {
  return request<LoginData>({ url: 'auth/login/', method: 'POST', data: payload, silent: true })
}

export function ssoLogin(ticket: string) {
  return request<LoginData & { sid: string }>({ url: 'sso/login/', method: 'POST', data: { ticket }, silent: true })
}

export function logout(refreshToken: string) {
  return request<{ refreshInvalid: boolean; prismSessionEnded: boolean }>({
    url: 'auth/logout/',
    method: 'POST',
    data: { refreshToken },
  })
}

export function getUserInfo() {
  return request<UserInfo>({ url: 'auth/userinfo/', method: 'GET' })
}

export function getMenus() {
  return request<MenuGroup[]>({ url: 'auth/menus/', method: 'GET' })
}
