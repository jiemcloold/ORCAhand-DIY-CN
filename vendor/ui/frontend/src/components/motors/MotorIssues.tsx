import { localize } from '../../i18n/localize'
// Active motor problems, one row each, above the per-motor grid.
//
// The grid answers "what is motor 12 doing"; this answers "what is wrong right
// now", which is the question an operator actually arrives with. Rows name the
// motor, the joint it drives and the fault itself — the latched bits verbatim,
// not a category — so nothing has to be hovered or clicked to be seen.

import type { MotorIssue } from './motorIssueRules'
import { RebootButton } from './RebootButton'

function SeverityDot({ severity }: { severity: MotorIssue['severity'] }) {
  const color = severity === 'error' ? 'var(--err)' : 'var(--warn)'
  return (
    <span
      aria-label={localize(severity)}
      title={localize(severity)}
      style={{
        display: 'inline-block',
        width: 6,
        height: 6,
        borderRadius: '50%',
        background: color,
      }}
    />
  )
}

export function MotorIssues({ issues }: { issues: MotorIssue[] }) {
  if (issues.length === 0) {
    return (
      <div style={{ fontSize: 10, color: 'var(--ok)', marginBottom: 6 }}>
        
        未发现舵机故障
      </div>
    )
  }

  const errors = issues.filter((i) => i.severity === 'error').length
  const warnings = issues.length - errors

  return (
    <div style={{ marginBottom: 8 }}>
      <div
        style={{
          fontSize: 9,
          fontWeight: 700,
          letterSpacing: 1,
          color: errors > 0 ? 'var(--err)' : 'var(--warn)',
          marginBottom: 3,
        }}
      >
        {localize(errors > 0 && `${errors} ERROR${errors === 1 ? '' : 'S'}`)}
        {localize(errors > 0 && warnings > 0 && ' · ')}
        {localize(warnings > 0 && `${warnings} WARNING${warnings === 1 ? '' : 'S'}`)}
      </div>
      <table className="motor-table motor-issues">
        <thead>
          <tr>
            <th aria-label={localize("severity")} />
            <th>舵机</th>
            <th>关节</th>
            <th title={localize("the latched error bits, or what the reading shows")}>
              
              错误
            </th>
            <th>详情</th>
            <th aria-label={localize("action")} />
          </tr>
        </thead>
        <tbody>
          {localize(issues.map((issue, index) => (
            <tr key={`${issue.motorId}-${issue.label}-${index}`}>
              <td>
                <SeverityDot severity={issue.severity} />
              </td>
              <td>{localize(issue.motorId)}</td>
              <td className="motor-joint">{localize(issue.joint ?? '--')}</td>
              <td
                className={issue.severity === 'error' ? 'err' : 'warn'}
                title={localize(issue.checks.join('\n'))}
              >
                {localize(issue.label)}
              </td>
              <td className="motor-issue-detail">{localize(issue.detail)}</td>
              <td>
                {localize(issue.reboot && (
                  <RebootButton
                    id={issue.motorId}
                    needsCooling={issue.reboot.needsCooling}
                  />
                ))}
              </td>
            </tr>
          )))}
        </tbody>
      </table>
    </div>
  )
}
