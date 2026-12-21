import { defineStore } from 'pinia'

import { getMenus, getUserInfo, login as apiLogin, logout as apiLogout, ssoLogin as apiSsoLogin } from '@/api/auth'
import { REFRESH_KEY, TOKEN_KEY } from '@/utils/request'
import type { MenuGroup, UserInfo } from '@/types/api'

export const useUserStore = defineStore('user', {
  state: () => ({
    info: null as UserInfo | null,
    menus: [] as MenuGroup[],
    loaded: false,
  }),
  getters: {
    loggedIn: (s) => Boolean(localStorage.getItem(TOKEN_KEY)),
  },
  actions: {
    async login(payload: { userName: string; password: string; captchaKey: string; captchaCode: string }) {
      const data = await apiLogin(payload)
      localStorage.setItem(TOKEN_KEY, data.token)
      localStorage.setItem(REFRESH_KEY, data.refreshToken)
      await this.fetchProfile()
    },
    async loginByPrism(ticket: string) {
      const data = await apiSsoLogin(ticket)
      localStorage.setItem(TOKEN_KEY, data.token)
      localStorage.setItem(REFRESH_KEY, data.refreshToken)
      await this.fetchProfile()
    },
    async fetchProfile() {
      this.info = await getUserInfo()
      this.menus = await getMenus()
      this.loaded = true
    },
    async logout() {
      const refresh = localStorage.getItem(REFRESH_KEY)
      if (refresh) await apiLogout(refresh).catch(() => undefined)
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(REFRESH_KEY)
      this.$reset()
    },
  },
})
