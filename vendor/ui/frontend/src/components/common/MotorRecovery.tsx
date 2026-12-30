import { useState } from 'react'
import { api } from '../../api/rest'
import { localize } from '../../i18n/localize'

type Reading={temperature:number|null;alarm:number|null;time:number;communication_ok:boolean}
export function MotorRecovery({motors,owner,official}:{motors?:Record<string,Reading>;owner:boolean;official:boolean}) {
  const [busy,setBusy]=useState<number|null>(null)
  const [result,setResult]=useState('')
  const alarms=Object.entries(motors??{}).filter(([,m])=>!!m.alarm)
  async function recover(id:number){
    setBusy(id);setResult('正在停止电机并检查，随后只重启所选舵机…')
    try {
      const r=await api.rebootMotor(id)
      setResult(r.cleared===true&&r.read_back?`${id} 号报警已清除，电机保持停止出力。若启动后再次报警，请检查绳索、机构阻力和校准，不要反复重启。`:
        r.read_back?`${id} 号重启后仍有报警，请检查对应关节，不要反复重启。`:`${id} 号重启后暂时没有回应，尚不能确认恢复，请重新检查连接。`)
    }catch(e){setResult(localize((e as Error).message))}
    finally{setBusy(null)}
  }
  if(official||(!alarms.length&&!result))return null
  return <section className="guide-strip" aria-label="舵机故障恢复">
    <b>舵机故障恢复</b>
    <p>先结束当前任务，检查对应关节没有卡住，再点击恢复。系统会先确认全部电机停止出力，只重启所选舵机；不会自动恢复运动。</p>
    {alarms.map(([id,m])=>{
      const fresh=Date.now()/1000-m.time<=5&&m.communication_ok
      const recoverable=!!m.alarm&&(m.alarm&~0x28)===0
      return <div key={id}>{id} 号：{recoverable?'过流／负载报警':`报警码 0x${m.alarm!.toString(16)}`} <button disabled={!owner||busy!==null||!fresh||!recoverable} onClick={()=>void recover(Number(id))}>{busy===Number(id)?'正在恢复…':`恢复 ${id} 号（重启舵机）`}</button>{!fresh?' 读数已过期，请先连接并重新检查。':!recoverable?' 此快捷入口仅处理过流／负载报警；过热应先冷却，供电和传感器故障需先排查。':''}</div>
    })}
    {result&&<p role="status" aria-live="polite">{result}</p>}
  </section>
}
