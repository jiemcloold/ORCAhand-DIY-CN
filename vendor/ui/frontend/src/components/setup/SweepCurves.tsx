import { localize } from '../../i18n/localize'
// The tension sweep per joint as curves along the travel: friction (solid)
// and static load (thin) against the share of the travel, the reference
// hand's curves dashed under them, departing stretches shaded. One small
// chart per joint, so the whole hand reads at a glance.

import type { SweepJointVerdict, SweepStatus } from '../../api/types'

const W = 260
const H = 110
const PAD = { l: 34, r: 8, t: 8, b: 18 }

const label = (joint: string) => joint.replace('_', ' ')

const WORD: Record<SweepStatus, string> = {
  none: '',
  ok: "well tensioned",
  slack: 'slack',
  over: 'tighter',
  under: "a little low",
  low: "too loose",
}

// A joint's verdict as the sweep shows it: a plain word; the colour says the rest.
export function verdictText(v: SweepJointVerdict): string {
  return WORD[v.status]
}

// What each line and band of the chart is.
function Legend() {
  const swatch = (className: string) => (
    <svg className="sweep-swatch" viewBox="0 0 24 8" aria-hidden="true">
      <line className={className} x1="1" x2="23" y1="4" y2="4" />
    </svg>
  )
  return (
    <div className="sweep-legend">
      <span>{localize(swatch('sweep-line friction'))}本机械手的运动摩擦</span>
      <span>{localize(swatch('sweep-ref friction'))}参考机械手的运动摩擦</span>
      <span>{localize(swatch('sweep-line static'))}本机械手的静态负载</span>
      <span>{localize(swatch('sweep-ref static'))}参考机械手的静态负载</span>
      <span><i className="sweep-band below" />低于参考曲线</span>
      <span><i className="sweep-band above" />高于参考曲线</span>
      <span className="dim">{localize("电流（mA）随行程位置变化，方向为伸直 → 弯曲")}</span>
    </div>
  )
}

function path(values: (number | null)[], sx: (i: number) => number, sy: (v: number) => number): string {
  let d = ''
  let pen = false
  values.forEach((v, i) => {
    if (v == null) {
      pen = false
      return
    }
    d += `${pen ? 'L' : 'M'} ${sx(i).toFixed(1)} ${sy(v).toFixed(1)} `
    pen = true
  })
  return d
}

export function SweepCurve({ joint, v, legend = false }: { joint: string; v: SweepJointVerdict; legend?: boolean }) {
  const all = [...v.friction, ...v.static, ...(v.ref_friction ?? []), ...(v.ref_static ?? [])].filter(
    (x): x is number => x != null,
  )
  const top = Math.max(10, ...all.map((x) => Math.abs(x))) * 1.1
  const n = v.friction.length
  const sx = (i: number) => PAD.l + ((i + 0.5) / n) * (W - PAD.l - PAD.r)
  const sy = (val: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - (val + top) / (2 * top))
  const y0 = sy(0)
  return (
    <figure className={`sweep-curve ${v.status}`}>
      <figcaption>
        <b>{localize(label(joint))}</b>
        <span className={`probe-verdict ${v.status}`}>{localize(verdictText(v))}</span>
        <small>
          
          运动摩擦 {localize(v.friction_ma ?? '—')}
          {localize(v.ref_friction_ma != null ? ` / ${v.ref_friction_ma}` : '')}{localize("  mA · 静态负载 ")}{localize(v.static_ma ?? '—')}
          {localize(v.ref_static_ma != null ? ` / ${v.ref_static_ma}` : '')}{localize(" mA\n        ")}</small>
      </figcaption>
      {localize(legend && <Legend />)}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={localize(`${label(joint)} current along the travel`)}>
        {localize(v.stretches.map((st, i) => (
          <rect
            key={i}
            className={`sweep-stretch ${st.kind} ${st.diff_ma < 0 ? 'below' : 'above'}`}
            x={PAD.l + (st.from / 100) * (W - PAD.l - PAD.r)}
            y={PAD.t}
            width={((st.to - st.from) / 100) * (W - PAD.l - PAD.r)}
            height={H - PAD.t - PAD.b}
          />
        )))}
        <line className="sweep-axis" x1={PAD.l} x2={W - PAD.r} y1={y0} y2={y0} />
        <text className="sweep-tick" x={PAD.l - 4} y={sy(top / 1.1) + 3} textAnchor="end">
          {localize(Math.round(top / 1.1))}
        </text>
        <text className="sweep-tick" x={PAD.l - 4} y={y0 + 3} textAnchor="end">
          0
        </text>
        <text className="sweep-tick" x={PAD.l} y={H - 5}>
          
          伸直
        </text>
        <text className="sweep-tick" x={W - PAD.r} y={H - 5} textAnchor="end">
          
          弯曲 · {localize(Math.round(v.travel_deg))}°
        </text>
        {localize(v.ref_friction && <path className="sweep-ref friction" d={path(v.ref_friction, sx, sy)} />)}
        {localize(v.ref_static && <path className="sweep-ref static" d={path(v.ref_static, sx, sy)} />)}
        <path className="sweep-line static" d={path(v.static, sx, sy)} />
        <path className="sweep-line friction" d={path(v.friction, sx, sy)} />
      </svg>
    </figure>
  )
}

export function SweepCurves({ joints, verdict }: { joints: string[]; verdict: Record<string, SweepJointVerdict> }) {
  const shown = joints.filter((j) => verdict[j])
  if (!shown.length) return null
  return (
    <div className="sweep-curves">
      {localize(shown.map((j) => (
        <SweepCurve key={j} joint={j} v={verdict[j]} />
      )))}
    </div>
  )
}
