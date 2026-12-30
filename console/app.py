from __future__ import annotations
import dataclasses,shutil
import asyncio,contextlib,fcntl,json,logging,os,secrets,threading,time,yaml
from pathlib import Path
from logging.handlers import RotatingFileHandler
from fastapi import APIRouter,HTTPException,Request
from fastapi.responses import JSONResponse,FileResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
from orca_ui.settings import UiSettings
from orca_ui.server import create_app as upstream_app
from orca_ui.hand.supervisor import load_config
from .state import ConsoleState,ROOT,CANONICAL
from . import safety

GLOBAL_STOP={'/api/estop','/api/console/stop'}
SAFE_POST={'/api/estop','/api/torque/disable','/api/operation/stop','/api/console/stop'}
WRITE_FILES={'calibrate','tension','guided_tension','slack_test','tension_sweep','wizard','configure_chain'}

def create_app(mock=False,port=5002,config=CANONICAL,runtime=None):
    if mock:
        if runtime is None or Path(runtime).resolve()==(ROOT/'runtime').resolve():
            runtime=ROOT/'runtime/mock'
        if Path(config).resolve()==CANONICAL.resolve():
            folder=Path(runtime)/'sample'
            folder.mkdir(parents=True,exist_ok=True)
            for filename in ('config.yaml','calibration.yaml'):
                if not (folder/filename).exists():
                    shutil.copyfile(ROOT/'vendor/ui/orca_ui/mock/model'/filename,folder/filename)
            config=folder/'config.yaml'
    os.environ['ORCA_HOME']=str(Path(runtime or ROOT/'runtime')/'orca')
    safety.install()
    settings=UiSettings(config_path=str(config),calibration_path=str(Path(config).with_name("calibration.yaml")),model_pinned=True,mock=mock,host='127.0.0.1',port=port,open_browser=False,
        library_dir=str(Path(runtime or ROOT/'runtime')/'library'),teleop_enabled=False)
    app=upstream_app(settings)
    # Append console endpoints ahead of upstream SPA catch-all.
    spa=app.router.routes.pop()
    state=ConsoleState(config,runtime);app.state.console=state
    service=app.state.service;operations=app.state.operations
    service.supervisor.config=dataclasses.replace(service.supervisor.config,calibration_path=str(state.config.with_name("calibration.yaml")))
    from .original_teleop import OriginalTeleop
    original=OriginalTeleop(state.runtime/'original-teleop.json');app.state.original_teleop=original
    state.generation=0;state.stopping=False;state.hardware_seen=False
    token=secrets.token_urlsafe(32);gate=asyncio.Lock();stop_lock=threading.Lock()
    safety.set_motion_guard(lambda: state.owner is not None and state.owns(state.owner) and not state.stopping and not (active() and operations._stop_event.is_set()))
    initial_life=app.router.lifespan_context
    # Never probe or acquire the physical bus merely because a daemon restarted.
    if not mock:service.supervisor._released=True
    state.audit('service_start',{'mock':mock,'versions':json.loads((ROOT/'versions.json').read_text())})

    def active():
        op=operations.snapshot()
        return bool(op and op['state'] not in ('done','error'))
    def stop(reason):
        if not stop_lock.acquire(blocking=False):return {'stopping':True}
        state.generation+=1;state.stopping=True
        try:
            if original.status()['active']:
                original.stop()
                report={'reason':reason,'requested_at':time.time(),'task_stopped':False,'camera_stopped':False,'torque_disabled':None,'message':'已请求官方程序退出；新版在当前位置关闭电机，请看终端结果'}
                state.stop_report=report
                return report
            started=time.time()
            report=service.estop()
            report['reason']=reason;report['requested_at']=started
            report['task_stopped']=not active()
            report['camera_stopped']=not original.status()['active']
            off=safety.status()['last_torque_off']
            if not mock:
                report['torque_disabled']=bool(off.get('confirmed')) if off and off['time']>=started else None
            state.stop_report=report
            state.audit('stop',report)
            return report
        finally:
            state.stopping=False;stop_lock.release()
    def refresh():
        # Requires idle/limp. External edits are never silently used during a move.
        if state.fingerprint()==state.loaded:return
        if active() or service.supervisor.status().torque_enabled or original.status()['active']:
            raise RuntimeError('校准文件已变化，请先停止所有任务并卸力，再重新连接')
        was_connected=service.session is not None
        service.supervisor.disconnect()
        service.supervisor.config=dataclasses.replace(load_config(str(state.config)),calibration_path=str(state.config.with_name("calibration.yaml")))
        state.loaded=state.fingerprint()
        if was_connected:
            service.supervisor.request_reconnect()
            raise RuntimeError('已重新加载最新校准，正在重连；连接完成后再启动')
    def preflight():
        refresh()
        if safety.status()['fault']:raise RuntimeError(safety.status()['fault'])
        if not mock and not state.calibration()['complete']:raise RuntimeError('校准不完整，请先完成校准')
        s=service.session
        if not s or not s.caps.motors:raise RuntimeError('请先连接机械手')
        if not mock:
            h=s.hand
            if h.config.type!='right' or h.config.motor_type!='feetech':raise RuntimeError('设备类型与右手飞特配置不符')
            pose=h.get_joint_position()
            if not getattr(h,'last_read_ok',True) or h.absent_motor_ids:raise RuntimeError('舵机读取失败或存在缺失 ID，禁止运动')

    async def watchdog():
        last_run=None;last_op_state=None;last_wall=time.time();last_mono=time.monotonic();last_sample=0
        while True:
            await asyncio.sleep(.5)
            try:
                wall=time.time();mono=time.monotonic()
                if wall-last_wall-(mono-last_mono)>3:
                    await asyncio.to_thread(stop,'电脑从睡眠唤醒，请检查后重新连接')
                    service.supervisor.disconnect()
                last_wall=wall;last_mono=mono
                if state.owner and (time.monotonic()>state.deadline or time.time()>state.wall_deadline):
                    if not original.status()['active']:await asyncio.to_thread(stop,'控制页面失联超过 10 秒')
                    with state.lock:state.owner=None
                if service.session is not None:state.hardware_seen=True
                op=operations.snapshot()
                if op and (op['run_id'],op['state'])!=last_op_state:
                    last_op_state=(op['run_id'],op['state'])
                    state.audit('operation',op)
                    if op['state'] in ('done','error'):
                        if op['kind']=='calibrate' and state.before_calibration is not None:
                            saved=state.config.parent/'calibration.yaml'
                            after=yaml.safe_load(saved.read_text()) or {}
                            changed=[]
                            for motor in range(1,18):
                                if any((state.before_calibration.get(key) or {}).get(motor)!=(after.get(key) or {}).get(motor) for key in ('motor_limits','joint_to_motor_ratios')):
                                    changed.append(service.supervisor.config.motor_to_joint_dict.get(motor,str(motor)))
                            state.last_save={'time':time.time(),'run_id':op['run_id'],'updated_joints':changed,'calibration_complete':state.calibration()['complete'],'partial_or_failed':op['state']=='error' or bool((op.get('result') or {}).get('stopped')),'fingerprint':state.fingerprint()}
                            state.audit('calibration_save',state.last_save);state.before_calibration=None
                        state.audit('operation_finished',{'operation':op,'calibration':state.calibration(),'safety':safety.status()})
                        # A maintenance routine legitimately writes these files; next task refreshes the session.
                if active() and mono-last_sample>=1:
                    samples={}
                    for topic in ('joints.target','joints.estimate','motors.telemetry'):
                        entry=app.state.hub.latest(topic)
                        if entry:samples[topic]={'time':entry[1],'data':entry[2]}
                    state.audit('telemetry_sample',samples);last_sample=mono
                off=safety.status()['last_torque_off']
                if not mock and state.stop_report and off and off['time']>=state.stop_report.get('requested_at',float('inf')) and off['confirmed'] and not active():
                    if state.stop_report.get('torque_disabled') is not True:
                        state.stop_report.update(torque_disabled=True,task_stopped=True)
                        state.audit('unload_confirmed',state.stop_report)
                if (service.supervisor.status().torque_enabled or active()) and safety.status()['fault']:
                    await asyncio.to_thread(stop,safety.status()['fault'])
            except asyncio.CancelledError:raise
            except Exception:logging.exception('console watchdog')

    @contextlib.asynccontextmanager
    async def lifespan(app):
        lockfile=open(state.runtime/'service.lock','a+')
        fcntl.flock(lockfile,fcntl.LOCK_EX|fcntl.LOCK_NB)
        async with initial_life(app):
            task=asyncio.create_task(watchdog())
            try:yield
            finally:
                await asyncio.to_thread(stop,'后台服务退出')
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):await task
        lockfile.close()
    app.router.lifespan_context=lifespan
    app.add_middleware(TrustedHostMiddleware,allowed_hosts=['127.0.0.1','localhost','testserver'])

    @app.middleware('http')
    async def authorize(request,call_next):
        path=request.url.path
        if request.method in ('POST','PUT','DELETE','PATCH'):
            origin=request.headers.get('origin')
            if origin and origin not in (f'http://127.0.0.1:{port}',f'http://localhost:{port}'):
                return JSONResponse({'detail':'不允许跨站控制'},403)
            if request.headers.get('x-console-token')!=token:return JSONResponse({'detail':'控制会话无效，请刷新页面'},403)
            page=request.headers.get('x-console-page','')
            if path!='/api/console/heartbeat' and path not in SAFE_POST and not state.owns(page):
                return JSONResponse({'detail':'当前页面只读；控制权属于另一页面或已过期'},409)
            if original.status()['active'] and path not in SAFE_POST and path not in ('/api/console/heartbeat','/api/console/original-teleop/stop'):
                return JSONResponse({'detail':'官方遥操独占设备，请先在终端 Ctrl+C 退出'},409)
            if path in GLOBAL_STOP:
                report=await asyncio.to_thread(stop,'用户停止')
                return JSONResponse({'ok':True,'report':report})
            if path in SAFE_POST:
                return await call_next(request)
            if path.startswith('/api/') and not path.startswith('/api/console/'):
                generation=state.generation
                async with gate:
                    try:
                        if state.stopping or generation!=state.generation:raise RuntimeError('停止过程中已丢弃旧命令')
                        raw=await request.body()
                        body=json.loads(raw) if raw.strip() and request.headers.get('content-type','').startswith('application/json') else {}
                        body=body or {}
                        if path in ('/api/model/select','/api/board/select','/api/hardware_version'):
                            raise RuntimeError('本操作台固定使用右手飞特 v2.1 配置；请勿切换为其他型号')
                        changing=('/config' in path and path.startswith('/api/motors/')) or path=='/api/motors/bus/baud' or path=='/api/operation/configure_chain/start'
                        if changing and (active() or original.status()['active'] or service.supervisor.status().torque_enabled):raise RuntimeError('改写电机配置前请停止并卸力')
                        if changing and request.headers.get('x-console-confirm')!='yes':raise RuntimeError('此操作会写入电机配置，需要明确确认')
                        is_start=path.startswith('/api/operation/') and path.endswith('/start')
                        is_reboot=path.startswith('/api/motors/') and path.endswith('/reboot')
                        is_motion=path.startswith('/api/motors/direct/') or path in ('/api/torque/enable','/api/joints/target','/api/joints/neutral','/api/joints/zero') or path.endswith('/apply')
                        if is_start:
                            if active() or original.status()['active']:raise RuntimeError('请先停止当前任务或摄像头预览')
                            await asyncio.to_thread(refresh)
                            kind=path.split('/')[-2]
                            for key,value in body.get('params',{}).items():
                                if 'current' in key and isinstance(value,(int,float)) and value>safety.status()['current_ceiling_ma']:
                                    raise RuntimeError('任务电流超过全局上限，请先在电机面板调整并确认')
                            if kind not in WRITE_FILES:await asyncio.to_thread(preflight)
                            if kind in WRITE_FILES:state.backup('启动 '+kind)
                            if kind=='calibrate':
                                saved=state.config.parent/'calibration.yaml'
                                state.before_calibration=(yaml.safe_load(saved.read_text()) or {}) if saved.exists() else {}
                            state.audit('operation_requested',{'kind':kind,'body':body,'calibration':state.calibration(),'safety':safety.status()})
                        if is_reboot:
                            if active() or original.status()['active']:raise RuntimeError('请先结束任务，再恢复舵机')
                            if service.session is None:raise RuntimeError('请先连接机械手')
                            report=await asyncio.to_thread(stop,'舵机故障恢复前停止')
                            if report.get('torque_disabled') is not True:raise RuntimeError('尚未确认所有电机停止出力，不能重启舵机')
                            # Official reboot restores RAM limits and leaves torque off.
                        if is_motion:
                            if active():raise RuntimeError('维护任务正在运行，禁止其他运动命令')
                            await asyncio.to_thread(preflight)
                            if not mock and path=='/api/torque/enable':
                                temps=await asyncio.to_thread(service.session.hand.get_motor_temp,True)
                                limit=service.session.hand.motor_client.max_operating_temp_c
                                samples=getattr(service.session.hand.motor_client,'_console_temperatures',{})
                                alarms={i:m['alarm'] for i,m in samples.items() if m['alarm']}
                                if alarms:raise RuntimeError('舵机仍有报警，禁止开启电机：'+str(alarms))
                                if len(temps)!=17 or any(t<=0 or t>=limit for t in temps.values()):raise RuntimeError('温度数据缺失或达到阈值，拒绝使能')
                        if path=='/api/control/max_current':
                            ma=int(body.get('ma',0))
                            if ma>safety.status()['current_ceiling_ma'] and request.headers.get('x-console-confirm')!='yes':raise RuntimeError('提高电流上限需要确认')
                            if not 1<=ma<=1500:raise RuntimeError('上限须在 1–1500 mA 内')
                            old_ceiling=safety.status()['current_ceiling_ma']
                            safety.set_ceiling(ma)
                        if path=='/api/reconnect':
                            # Reopen for diagnosis without clearing an unverified stop.
                            off=safety.status()['last_torque_off']
                            if off and off.get('confirmed'):safety.reset_fault()
                        if path=='/api/reconnect':await asyncio.to_thread(refresh)
                        if path.startswith('/api/operation/') and path.endswith(('/input','/pause','/resume')):
                            op=operations.snapshot()
                            if not op or request.headers.get('x-console-run')!=op['run_id']:raise RuntimeError('任务已变化，请刷新后重试')
                        response=await call_next(request)
                        if path=='/api/control/max_current' and response.status_code>=400:safety.set_ceiling(old_ceiling)
                        state.audit('request',{'path':path,'status':response.status_code})
                        return response
                    except (ValueError,RuntimeError) as e:return JSONResponse({'detail':str(e)},409)
        return await call_next(request)

    router=APIRouter(prefix='/api/console')
    @router.get('/bootstrap')
    def bootstrap():return {'token':token,'mock':mock,'port':port}
    @router.post('/heartbeat')
    def heartbeat(body:dict):return state.heartbeat(body.get('page'))
    @router.get('/health')
    def health():return {'ok':True,'original_teleop':original.status(),'mock':mock,'calibration':state.calibration(),'safety':{**safety.status(),'telemetry':safety.telemetry()},'stop_report':state.stop_report,'previous_stop_report':state.previous_stop_report,'owner':state.owner,'last_save':state.last_save,'versions':json.loads((ROOT/'versions.json').read_text())}
    @router.post('/recheck-stop')
    async def recheck_stop():
        async with gate:
            if original.status()['active']:raise HTTPException(409,'请先退出官方遥操，再检查设备')
            if active() or original.status()['active']:raise HTTPException(409,'请先结束当前任务，再检查停止状态')
            if service.session is None:
                await asyncio.to_thread(service.supervisor.request_reconnect)
                for _ in range(50):
                    if service.session is not None:break
                    await asyncio.sleep(.1)
            if service.session is None:raise HTTPException(409,'尚未连接到舵机，请检查 12V 电源和 USB，连接后再检查')
            report=await asyncio.to_thread(stop,'重新检查停止状态')
            if report.get('torque_disabled'):safety.reset_fault()
            return {'report':report,'safety':safety.status()}
    @router.get('/original-teleop')
    def original_status():return original.status()
    @router.post('/original-teleop/start')
    async def original_start(body:dict):
        if body.get('source','mediapipe')!='mediapipe' or not isinstance(body.get('dry_run',False),bool):
            raise HTTPException(422,'仅支持摄像头输入，预览参数须为布尔值')
        if mock:
            raise HTTPException(409,'模拟模式不启动外部遥操程序')
        if state.config!=CANONICAL.resolve() or state.runtime.resolve()!=(ROOT/'runtime').resolve():
            raise HTTPException(409,'独立遥操只支持默认实机配置和运行目录')
        if 'dry_run' not in body:
            raise HTTPException(422,'请明确选择预览或实物控制')
        async with gate:
            if original.status()['active']:raise HTTPException(409,'官方遥操已经运行')
            if active():raise HTTPException(409,'请先结束维护任务')
            if body.get('dry_run') is not True and not state.calibration()['complete']:raise HTTPException(409,'校准未完成，拒绝自动校准；可先预览虚拟手')
            had_torque=service.supervisor.status().torque_enabled
            report=await asyncio.to_thread(stop,'切换官方遥操')
            if had_torque and report.get('torque_disabled') is not True:raise HTTPException(409,'尚未确认卸力，不能交接串口')
            await asyncio.to_thread(service.supervisor.disconnect)
            try:return await asyncio.to_thread(original.start,source=body.get("source","mediapipe"),dry_run=body.get("dry_run",False))
            except (RuntimeError,ValueError) as error:raise HTTPException(409,str(error))
    @router.post('/original-teleop/stop')
    def original_stop():return original.stop()
    @router.get('/backups')
    def backups():return state.backups()
    @router.post('/backup')
    def backup():return {'id':state.backup('手动备份')}
    @router.post('/restore')
    def restore(body:dict,request:Request):
        if request.headers.get('x-console-confirm')!='yes':raise HTTPException(409,'恢复校准需要确认')
        if active() or original.status()['active'] or service.supervisor.status().torque_enabled:raise HTTPException(409,'请先停止并卸力')
        if not mock and not (state.stop_report or {}).get('torque_disabled'):raise HTTPException(409,'尚未确认卸力，不能恢复')
        service.supervisor.disconnect()
        state.restore(body.get('id',''))
        return {'ok':True,'calibration':state.calibration()}
    @router.get('/history')
    def history():return state.history()
    @router.get('/history/download')
    def download():
        return FileResponse(state.runtime/'history.jsonl',filename='orca-history.jsonl',media_type='application/x-ndjson')
    app.include_router(router)
    # Browser stream cannot bypass the HTTP ownership/preflight gate.
    from orca_ui.api import ws as ws_module
    # Gate wrapper for all browser websocket command messages; telemetry is read-only.
    from .ws_guard import BrowserGuard
    app.add_middleware(BrowserGuard,token=token,state=state,port=port)
    from .operations import StressOperation,CheckMotorOperation
    operations.register(StressOperation);operations.register(CheckMotorOperation)
    app.router.routes.append(spa)
    return app

def main():
    import argparse,uvicorn
    p=argparse.ArgumentParser();p.add_argument('--mock',action='store_true');p.add_argument('--port',type=int,default=5002);p.add_argument('--config',default=str(CANONICAL));p.add_argument('--runtime')
    a=p.parse_args()
    if a.mock and (a.config!=str(CANONICAL) or a.runtime):
        p.error('模拟模式使用隔离的样例，请移除 --config 和 --runtime')
    if not a.mock and not Path(a.config).exists():
        p.error('缺少实机配置，请先阅读 README；体验操作台请使用 --mock')
    logdir=ROOT/'runtime/logs';logdir.mkdir(parents=True,exist_ok=True)
    handler=RotatingFileHandler(logdir/'service.log',maxBytes=5_000_000,backupCount=5)
    logging.basicConfig(level=logging.INFO,handlers=[handler,logging.StreamHandler()],format='%(asctime)s %(levelname)s %(name)s %(message)s')
    uvicorn.run(create_app(a.mock,a.port,a.config,a.runtime),host='127.0.0.1',port=a.port,access_log=False)
if __name__=='__main__':main()
