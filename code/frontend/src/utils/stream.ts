// SSE 消费工具：fetch 流式读取（EventSource 不支持自定义 Authorization 头），断线 5 秒重连。
// 后端帧格式：`data: {json}\n\n`（见 /api/v1/stream/status/）。
export function openStream<T>(url: string, onData: (d: T) => void): () => void {
  let stopped = false
  let timer: number | undefined

  const run = async () => {
    while (!stopped) {
      try {
        const token = localStorage.getItem('frpmgr.token') ?? ''
        const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        if (!res.ok || !res.body) throw new Error(`stream ${res.status}`)
        const reader = res.body.getReader()
        const dec = new TextDecoder()
        let buf = ''
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          buf += dec.decode(value, { stream: true })
          let idx: number
          while ((idx = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, idx)
            buf = buf.slice(idx + 2)
            const line = chunk.split('\n').find(l => l.startsWith('data: '))
            if (line) {
              try { onData(JSON.parse(line.slice(6)) as T) } catch { /* 忽略坏帧 */ }
            }
          }
        }
      } catch { /* 断线：等待后重连 */ }
      if (stopped) return
      await new Promise<void>(r => { timer = window.setTimeout(r, 5000) })
    }
  }
  void run()
  return () => { stopped = true; if (timer) window.clearTimeout(timer) }
}
