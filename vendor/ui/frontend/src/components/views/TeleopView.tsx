import { useEffect, useState } from 'react'
import { consoleApi } from '../../api/console'

type State = {active:boolean;phase:string;exit_code?:number;message?:string;dry_run?:boolean}
export function TeleopView() {
  const [state,setState]=useState<State>({active:false,phase:'idle'})
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  useEffect(()=>{const refresh=()=>consoleApi('original-teleop').then(setState).catch(()=>{});void refresh();const t=setInterval(()=>void refresh(),1500);return()=>clearInterval(t)},[])
  const action=async(kind:string,dryRun=false)=>{setBusy(true);setError('');try{
    setState(await consoleApi('original-teleop/'+kind,{dry_run:dryRun}))
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}}
  return <div className="setup-card">
    <div className="setup-card-title">官方遥操作 · 右手摄像头</div>
    <p>使用最新官方映射和控制程序。先预览虚拟手，确认动作后退出预览，再启动实物控制。</p>
    <p>打开终端和相机窗口后，保持右手张开、平展约一秒，完成手部比例估计。</p>
    <div className="setup-card-row">
      <button className="btn btn-secondary" disabled={busy||state.active} onClick={()=>void action('start',true)}>预览虚拟手（不连接实物）</button>
      <button className="btn btn-primary" disabled={busy||state.active} onClick={()=>{if(window.confirm('请确认右手已独立校准、周围无人接触、可随时切断电源。独立程序不受网页限流和失联保护，关闭网页不会停止。确认启动实物？'))void action('start',false)}}>启动实物控制</button>
      {state.active&&<button className="btn btn-secondary" disabled={busy} onClick={()=>void action('stop')}>退出遥操并关闭电机</button>}
    </div>
    <p>状态：{({idle:'未运行',starting:'正在打开终端',running:'运行中，请看终端和预览窗口',stopping:'正在退出',finished:'已退出',error:'启动或运行出错，请查看终端'} as Record<string,string>)[state.phase]??state.phase}{state.active&&(state.dry_run?' · 虚拟预览':' · 实物控制')}</p>
    <p>按终端 Ctrl+C 或点击退出。新版在当前位置关闭电机出力，不先回零。关闭网页不会停止独立程序。</p>
    <p>控制台与遥操共用升级后的校准副本。校准无效时拒绝实物启动，不自动校准。实物电流按配置执行，网页限流不作用于独立程序。</p>
    {(error||state.message)&&<div role="alert" className="setup-card-reason">{error||state.message}</div>}
  </div>
}
