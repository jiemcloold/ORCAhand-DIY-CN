"""Launch official teleop in Terminal."""
import fcntl,json,os,signal,subprocess,sys,time,threading,uuid
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def teleop_repo(root):
    # Terminal and launchd do not necessarily share environment variables.
    setting=root/'runtime/teleop-path.txt'
    value=setting.read_text(encoding="utf-8").strip() if setting.exists() else ""
    if not value:
        return root.parent/'upstream-2026-12-01/orca_teleop'
    return (root/Path(value).expanduser()).resolve()

REPO=teleop_repo(ROOT)
CONFIG=ROOT/'runtime/models/v2/orcahand-right/config.yaml'
STATE=ROOT/'runtime/original-teleop.json'
COMMAND=ROOT/'scripts/original-teleop.command'

def save(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix('.'+uuid.uuid4().hex+'.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False));tmp.replace(path)

class OriginalTeleop:
    def __init__(self,path=STATE):self.path=Path(path);self.lock=threading.RLock()
    def status(self):
        try: data=json.loads(self.path.read_text())
        except (OSError,ValueError):return {'phase':'idle','active':False}
        phase=data.get('phase')
        alive=False
        for pid in (data.get('pid'),data.get('child_pid')):
            if pid:
                try:os.kill(pid,0);alive=True
                except ProcessLookupError:pass
        active=(phase=='starting' and time.time()-data['started_at']<30) or (phase in ('running','stopping') and alive)
        return {**data,'active':active,'phase':phase if active or phase in ('finished','error') else 'idle'}
    def start(self,source="mediapipe",dry_run=False):
        if source != "mediapipe":raise ValueError("不支持的输入设备")
        if not isinstance(dry_run,bool):raise ValueError("预览参数必须为布尔值")
        with self.lock:
            if self.status()['active']:raise RuntimeError('官方遥操已经启动，请勿重复点击')
            if not (REPO/'.venv/bin/python').exists():raise RuntimeError('官方遥操 Python 环境不存在')
            if not (ROOT/'vendor/models/v2/models/urdf/orcahand_right.urdf').is_file():
                raise RuntimeError('缺少右手模型，请按 README 安装可选遥操依赖')
            save(self.path,{'phase':'starting','started_at':time.time(),'source':source,'dry_run':dry_run})
            result=subprocess.run(['/usr/bin/open','-a','Terminal',str(COMMAND)],capture_output=True,text=True,timeout=10)
            if result.returncode:
                save(self.path,{'phase':'error','message':'无法打开终端：'+result.stderr})
                raise RuntimeError('无法打开官方遥操终端')
            return self.status()
    def stop(self):
        with self.lock:
            data=self.status()
            if data['active'] and data.get('pid'):
                try:os.kill(data['pid'],signal.SIGINT)
                except ProcessLookupError:
                    if data.get('child_pid'):os.killpg(data['child_pid'],signal.SIGINT)
                # Runner remains owner until the official shutdown routine finishes.
                return {**data,'phase':'stopping'}
            if data['phase']=='starting':save(self.path,{'phase':'idle'})
            return self.status()

def run():
    lease=open(ROOT/'runtime/original-teleop.lock','a+')
    try:fcntl.flock(lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:return
    manager=OriginalTeleop(STATE)
    data=manager.status()
    if data['phase']!='starting' or not data['active']:return
    if data.get('source','mediapipe')!='mediapipe':
        save(STATE,{'phase':'error','message':'仅支持摄像头输入'})
        return
    env=os.environ.copy()
    env.pop('PYTHONPATH',None)
    env['ORCAHAND_DESCRIPTION_DIR']=str(ROOT/'vendor/models')
    env['ORCA_HOME']=str(ROOT/'runtime/orca')
    env['MPLCONFIGDIR']=str(ROOT/'runtime/matplotlib')
    argv=[str(REPO/'.venv/bin/python'),str(ROOT/'scripts/official_teleop.py'),'--model_path',str(CONFIG),'--hand','right','--source','mediapipe','--viewer']
    argv.append('--show-video')
    if data.get('dry_run'):argv.append('--dry-run')
    print('启动最新版官方遥操。按 Ctrl+C 退出，在当前位置关闭电机出力。',flush=True)
    print('预览模式不连接实物。实物控制前请确认 12V 电源和风扇。',flush=True)
    child=None
    def stop(*_):
        if child is not None and child.poll() is None:os.killpg(child.pid,signal.SIGINT)
    signal.signal(signal.SIGINT,stop);signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGHUP,stop)
    try:
        child=subprocess.Popen(argv,cwd=REPO,env=env,start_new_session=True)
        save(STATE,{**data,'phase':'running','pid':os.getpid(),'child_pid':child.pid,'started_at':data['started_at']})
        code=child.wait()
        save(STATE,{**data,'phase':'finished' if code==0 else 'error','exit_code':code,'ended_at':time.time()})
        print(f'官方遥操已退出，退出码 {code}。',flush=True)
    except Exception as error:
        stop();save(STATE,{**data,'phase':'error','message':str(error)})
        raise
    finally:
        print('结束使用后，请关闭风扇电池盒的开关，避免耗尽电池。程序退出不会关闭风扇。',flush=True)
        lease.close()

if __name__=='__main__':run()
