/** 与原型一致的 toast（.toasts 容器 + .toast 卡片，slideIn 动画在 prototype.css）。 */
importIconOnce()
function importIconOnce() { /* icons are in index.html sprite */ }

type Level = 'success' | 'info' | 'warn' | 'error'
const ICON: Record<Level, string> = { error: 'x-circle', warn: 'alert-triangle', info: 'info', success: 'check-circle' }

export function notify(type: Level, title: string, text?: string) {
  let box = document.getElementById('toasts')
  if (!box) {
    box = document.createElement('div')
    box.id = 'toasts'
    box.className = 'toasts'
    document.body.appendChild(box)
  }
  const el = document.createElement('div')
  el.className = `toast ${type === 'warn' ? 'warn' : type === 'error' ? 'error' : type === 'info' ? 'info' : ''}`
  el.innerHTML = `<svg class="ico"><use href="#i-${ICON[type]}"/></svg>` +
    `<div style="flex:1"><b>${title}</b>${text ? `<span>${text}</span>` : ''}</div>` +
    `<button class="x-btn"><svg class="ico"><use href="#i-x"/></svg></button>`
  box.appendChild(el)
  const close = () => {
    el.style.opacity = '0'
    el.style.transform = 'translateX(20px)'
    el.style.transition = '.2s'
    setTimeout(() => el.remove(), 200)
  }
  el.querySelector('.x-btn')?.addEventListener('click', close)
  setTimeout(close, 4200)
}
