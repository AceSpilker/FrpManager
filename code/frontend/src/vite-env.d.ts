/// <reference types="vite/client" />

declare module 'prism-sso' {
  export function startSsoLogin(opts: { base: string; appId: string; redirect: string }): Promise<void>
  export function consumeSsoCallback(opts: { appId: string }): { ticket: string; back?: string }
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'

  const component: DefineComponent<object, object, unknown>
  export default component
}
