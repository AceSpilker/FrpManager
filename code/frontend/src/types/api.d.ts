/** 统一响应体（docs/api.html · 通用约定） */
export interface Envelope<T = unknown> {
  code: number
  msgCode: string
  data: T
}

export interface LoginData {
  token: string
  refreshToken: string
  userName: string
  viaPrism: boolean
  roles: string[]
  perms: string[]
}

export interface MenuNode {
  key: string
  title: string
  path: string
  icon: string
  perm: string
}

export interface MenuGroup {
  label: string
  items: MenuNode[]
}

export interface UserInfo {
  id: number
  userName: string
  nickname: string
  avatar: string
  deptName: string
  roles: string[]
  perms: string[]
  viaPrism: boolean
}
