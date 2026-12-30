import { localize } from '../i18n/localize'
import { useOperationStore } from '../state/operationStore'
export let token = ''
const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
export const page = (navigation?.type === 'reload' ? sessionStorage.getItem('orca-console-page') : null) || crypto.randomUUID()
sessionStorage.setItem('orca-console-page', page)
let current = 900
export async function bootstrap() {
  const r = await fetch('/api/console/bootstrap'); const b = await r.json(); token = b.token; return b
}
export async function consoleFetch(path: string, init: RequestInit = {}) {
  // A reminder must never delay a stop request or require confirmation.
  if (init.method === 'POST') {
    if (['/api/estop','/api/disconnect','/api/torque/disable','/api/console/original-teleop/stop'].includes(path))
      window.dispatchEvent(new CustomEvent('orca-fan-reminder',{detail:'stop'}))
    if (['/api/reconnect','/api/torque/enable','/api/console/original-teleop/start'].includes(path))
      window.dispatchEvent(new CustomEvent('orca-fan-reminder',{detail:'start'}))
  }
  if (!token) await bootstrap()
  const h = new Headers(init.headers)
  h.set('x-console-token', token); h.set('x-console-page', page)
  const run = useOperationStore.getState().operation?.run_id
  if (run) h.set('x-console-run', run)
  const changing = path.includes('/config') && path.startsWith('/api/motors/') || path === '/api/motors/bus/baud' || path.includes('configure_chain/start') || path === '/api/console/restore'
  let ma = current
  if (path === '/api/control/max_current' && init.body) ma = JSON.parse(String(init.body)).ma
  if (changing || ma > current) {
    if (!confirm(localize(changing ? '此操作会改写保存的数据或电机配置。确认继续？' : `将电流上限提高至 ${ma} mA，确认继续？`))) throw Error('已取消')
    h.set('x-console-confirm', 'yes')
  }
  const r = await fetch(path, { ...init, headers: h })
  if (r.ok && path === '/api/control/max_current') current = ma
  return r
}
export async function consoleApi(path: string, body?: unknown) {
  const r = await consoleFetch('/api/console/' + path, body === undefined ? {} : {method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data = await r.json(); if (!r.ok) throw Error(data.detail || r.statusText); return data
}
