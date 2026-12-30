import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '../../state/appStore'

export function PowerReminders({officialActive}:{officialActive:boolean}) {
  const [ending,setEnding]=useState(false)
  const [hidden,setHidden]=useState(false)
  const previous=useRef(officialActive)
  const status=useAppStore(s=>s.status)
  const error=useAppStore(s=>s.error)
  useEffect(()=>{
    const onReminder=(event:Event)=>{setEnding((event as CustomEvent).detail==='stop');setHidden(false)}
    window.addEventListener('orca-fan-reminder',onReminder)
    return()=>window.removeEventListener('orca-fan-reminder',onReminder)
  },[])
  useEffect(()=>{
    if(previous.current&&!officialActive){setEnding(true);setHidden(false)}
    if(officialActive)setEnding(false)
    previous.current=officialActive
  },[officialActive])
  const message=[status?.message,error].filter(Boolean).join(' ')
  const noResponse=!status?.released&&status?.state!=='connected'&&/no motor (responded|answered)|没有舵机回应|无舵机响应/i.test(message)
  return <>
    {!hidden?<div role="status" className="guide-strip" aria-live="polite">
      <button onClick={()=>setHidden(true)}>收起提醒</button><b>{ending?'使用结束，请检查独立风扇电源。':'使用机械手前，请确认散热风扇正常运转。'}</b>
      <p>作者的风扇由独立电池盒供电，断开舵机电源不会关闭风扇。请按自己的接线检查供电，网页无法检测风扇。</p>
      <p>关闭网页前也请检查风扇。官方遥操若仍在运行，请先退出遥操，使用结束后再关风扇。</p>
    </div>:<button onClick={()=>setHidden(false)}>查看风扇提醒</button>}
    {noResponse&&<div role="alert" className="console-alert">舵机没有回应，请先检查是否忘接 12V 电源。只插 USB 能让电脑识别调试板，但不能正常给舵机供电。若已接通 12V，再检查电源插头和调试板到舵机的连接；软件无法仅凭“没有回应”确定是没插电源。</div>}
  </>
}
