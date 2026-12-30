from pathlib import Path
import hashlib,json,shutil,time,uuid,threading,os,math
import yaml

ROOT=Path(__file__).resolve().parents[1]
CANONICAL=ROOT/'runtime/models/v2/orcahand-right/config.yaml'
FILES=('config.yaml','local_config.yaml','calibration.yaml','calibration.previous.yaml','setup.yaml')

class ConsoleState:
    def __init__(self,config=CANONICAL,runtime=None):
        self.config=Path(config).resolve();self.runtime=Path(runtime or ROOT/'runtime')
        self.runtime.mkdir(parents=True,exist_ok=True)
        self.owner=None;self.deadline=0.;self.wall_deadline=0.;self.lock=threading.RLock()
        self.loaded=self.fingerprint();self.active=None;self.stop_report=None;self.before_calibration=None;self.last_save=None
        self.previous_stop_report=None
        for event in self.history():
            if event.get('event') in ('stop','unload_confirmed'):
                self.previous_stop_report=event['data']
                break
    def fingerprint(self):
        return {n:hashlib.sha256((self.config.parent/n).read_bytes()).hexdigest() for n in FILES if (self.config.parent/n).exists()}
    def calibration(self):
        p=self.config.parent/'calibration.yaml'
        error=None
        try:
            data=yaml.safe_load(p.read_text()) if p.exists() else {}
            data=data or {};limits=data.get('motor_limits',{}) or {}
            from orca_core.hand_config import OrcaHandConfig
            from orca_core.calibration import CalibrationResult
            cfg=OrcaHandConfig.from_config_path(str(self.config),calibration_path=str(p))
            result=CalibrationResult.from_calibration_path(str(p),cfg.motor_ids,config=cfg) if p.exists() else CalibrationResult.empty(cfg.motor_ids)
            if not p.exists():
                return dict(path=str(self.config),modified=None,complete=False,error=None,
                            fingerprint=self.fingerprint(),changed=self.fingerprint()!=self.loaded,
                            motor_count=0,wrist_calibrated=False)
            limits=result.motor_limits_dict;ratios=result.joint_to_motor_ratios_dict
            ok=bool(limits) and all(i in limits and len(limits[i])==2 and all(math.isfinite(float(v)) for v in limits[i]) and limits[i][0]!=limits[i][1] and i in ratios and math.isfinite(float(ratios[i])) and float(ratios[i])!=0 for i in range(1,18))
        except (ValueError,TypeError,AttributeError,OSError,yaml.YAMLError) as e:
            data={};limits={};ok=False;error=str(e)
        return {'path':str(self.config),'modified':p.stat().st_mtime if p.exists() else None,'complete':bool(ok),'error':error,'fingerprint':self.fingerprint(),'changed':self.fingerprint()!=self.loaded,'motor_count':len(limits),'wrist_calibrated':data.get('wrist_calibrated',False)}
    def heartbeat(self,page,now=None):
        now=time.monotonic() if now is None else now
        if not isinstance(page,str) or not 8<=len(page)<=100:raise ValueError('无效控制页面')
        with self.lock:
            # Expiry is handled by watchdog BEFORE allowing takeover, never silently.
            if self.owner is None:self.owner=page
            if self.owner==page:
                self.deadline=now+10;self.wall_deadline=time.time()+10
            return {'owner':self.owner==page,'owner_id':self.owner,'expires_in':max(0,self.deadline-now)}
    def owns(self,page):return self.owner==page and time.monotonic()<self.deadline and time.time()<self.wall_deadline
    def backup(self,reason):
        ident=time.strftime('%Y%m%d-%H%M%S')+'-'+uuid.uuid4().hex[:6]
        folder=self.runtime/'backups'/ident;folder.mkdir(parents=True)
        for n in FILES:
            p=self.config.parent/n
            if p.exists():shutil.copy2(p,folder/n)
        (folder/'meta.json').write_text(json.dumps({'reason':reason,'time':time.time(),'fingerprint':self.fingerprint()},ensure_ascii=False,indent=2))
        return ident
    def backups(self):
        folder=self.runtime/'backups'
        return [{'id':p.name,**json.loads((p/'meta.json').read_text())} for p in sorted(folder.glob('*'),reverse=True) if (p/'meta.json').exists()]
    def restore(self,ident):
        if '/' in ident or '..' in ident:raise ValueError('无效备份名')
        p=self.runtime/'backups'/ident
        if not (p/'calibration.yaml').exists():raise ValueError('备份没有校准文件')
        data=yaml.safe_load((p/'calibration.yaml').read_text())
        if not isinstance(data,dict) or not data.get('motor_limits'):raise ValueError('备份校准格式无效')
        self.backup('恢复前自动备份')
        for n in FILES:
            if (p/n).exists():
                tmp=self.config.parent/(n+'.console-tmp');shutil.copy2(p/n,tmp);os.replace(tmp,self.config.parent/n)
        self.audit('restore',{'backup':ident})
    def audit(self,event,data):
        p=self.runtime/'history.jsonl'
        with self.lock:
            if p.exists() and p.stat().st_size>10_000_000:os.replace(p,p.with_suffix('.previous.jsonl'))
            with p.open('a') as f:f.write(json.dumps({'time':time.time(),'event':event,'data':data},ensure_ascii=False,default=str)+'\n')
    def history(self):
        p=self.runtime/'history.jsonl'
        if not p.exists():return []
        return [json.loads(x) for x in p.read_text().splitlines()[-300:]][::-1]
