/**
 * prism-sso（本地包 BasicFramework/sdk/js）的动态封装。
 * 用运行时变量做动态 import，包未安装时不阻断构建；登录页据此隐藏基座按钮。
 */
export const PRISM_BASE = (import.meta.env.VITE_PRISM_BASE as string | undefined) ?? ''

export function prismAvailable(): boolean {
  return Boolean(PRISM_BASE)
}

interface PrismSsoModule {
  startSsoLogin(opts: { base: string; appId: string; redirect: string }): Promise<void>
  consumeSsoCallback(opts: { appId: string }): { ticket: string; back?: string }
}

let modPromise: Promise<PrismSsoModule> | null = null

async function loadSdk(): Promise<PrismSsoModule> {
  // 运行时拼出包名：未安装 prism-sso 时不阻断构建，调用失败由上层降级
  const pkg = ['prism', '-sso'].join('')
  modPromise = modPromise ?? (import(/* @vite-ignore */ pkg) as Promise<PrismSsoModule>)
  return modPromise
}

/** 跳基座授权页；成功后基座回跳 /#/sso-callback */
export async function startSsoLogin(): Promise<void> {
  const mod = await loadSdk()
  await mod.startSsoLogin({ base: PRISM_BASE, appId: 'frpmanager', redirect: `${location.origin}/#/sso-callback` })
}

/** 回调页：校验 state、取出票据；失败抛错（页面按 msgCode 提示） */
export async function consumeTicket(): Promise<string> {
  const mod = await loadSdk()
  const { ticket } = mod.consumeSsoCallback({ appId: 'frpmanager' })
  return ticket
}
