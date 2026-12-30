"""Console-only safety integration. No upstream working checkout is modified."""
import threading,time,logging,json
import numpy as np

_ceiling = 900
_fault = None
_last_off = None
_off_fault = None
_monitor_fault = None
_lock = threading.RLock()
_installed = False
_motion_guard = None
_fault_details = None

def set_motion_guard(check):
    global _motion_guard
    _motion_guard=check

def set_ceiling(ma):
    global _ceiling
    if not 1 <= int(ma) <= 1500: raise ValueError('电流须为 1–1500 mA')
    _ceiling=int(ma)

def status():
    return {'current_ceiling_ma':_ceiling,'fault':_fault or _off_fault or _monitor_fault,'fault_details':_fault_details,'last_torque_off':_last_off}

def latch(message,details=None):
    global _fault,_fault_details
    _fault=message
    if details is not None:
        _fault_details=details
        logging.error("safety fault evidence: %s",json.dumps(details,ensure_ascii=False))

def classify_stop(readings,write_failed=(),all_motors=True):
    # A status alarm is independent of the RAM torque-enable value.
    motors={str(i):{'write_acknowledged':i not in write_failed,'communication_ok':result==0,
                    'torque_enabled':bool(value) if result==0 else None,
                    'alarm':int(error) if result==0 else None}
            for i,(value,result,error) in readings.items()}
    failed=[i for i,(value,result,error) in readings.items() if result!=0 or value!=0]
    return {'time':time.time(),'confirmed':bool(readings) and all_motors and not failed,
            'failed_ids':failed,'write_failed_ids':list(write_failed),'motors':motors}

def install():
    global _installed
    if _installed:return
    _installed=True
    from orca_core.hardware.feetech_client import FeetechClient
    from orca_core.hardware_hand import OrcaHand
    from orca_core.hardware.feetech.protocol_packet_handler import protocol_packet_handler
    original_plan=FeetechClient._goal_current_plan
    def plan(self,ids,currents):
        values=np.asarray(currents,dtype=float)
        if not np.all(np.isfinite(values)):raise ValueError("电流必须是有限数值")
        return original_plan(self,ids,np.minimum(values,_ceiling))
    FeetechClient._goal_current_plan=plan
    from orca_core.hardware.feetech_registers import HLS
    # This board produced a sync temperature of 75 C for ID 1 while the
    # immediately following addressed read returned 45 C (see acceptance log).
    # Use the driver's existing checked per-ID transactions for all callers.
    def temperature(self):
        self.check_connected()
        from orca_core.hardware.feetech_registers import HLS
        values=[]; motors={}
        with self._bus_lock:
            for motor_id in self.motor_ids:
                value,result,error=self.packet_handler.read1ByteTxRx(motor_id,HLS.PRESENT_TEMPERATURE)
                valid=result==0 and 0<value<256
                values.append(value if valid else 0)
                motors[str(motor_id)]={'temperature':float(value) if valid else None,'time':time.time(),'communication_ok':result==0,'alarm':int(error) if result==0 else None}
                if result==0 and error:self._log_status_error(motor_id,error,'temperature read')
        self._console_temperatures=motors
        return np.array(values,dtype=float)
    FeetechClient.read_temperature=temperature
    original_init=FeetechClient.__init__
    def init(self,*a,**kw):
        original_init(self,*a,**kw)
        self._current_limit_raw={i:min(raw,int(_ceiling/HLS.CURRENT_SCALE_MA)) for i,raw in self._current_limit_raw.items()}
    FeetechClient.__init__=init
    original_bytes=FeetechClient._current_bytes
    def current_bytes(self,motor_id):
        self._current_limit_raw[motor_id]=min(self._current_limit_raw.get(motor_id,0),int(_ceiling/HLS.CURRENT_SCALE_MA))
        return original_bytes(self,motor_id)
    FeetechClient._current_bytes=current_bytes
    original_restore=FeetechClient._restore_ram_after_reboot
    def restore(self,motor_id):
        current_bytes(self,motor_id)
        return original_restore(self,motor_id)
    FeetechClient._restore_ram_after_reboot=restore
    original_position=FeetechClient.write_desired_pos
    def position(self,*a,**kw):
        if status()['fault']:raise RuntimeError(status()['fault'])
        if _motion_guard is not None and not _motion_guard():
            raise RuntimeError('控制页面已失联或停止，拒绝新的运动目标')
        return original_position(self,*a,**kw)
    FeetechClient.write_desired_pos=position
    original_torque=FeetechClient.set_torque_enabled
    def torque(self,motor_ids,enabled,retries=3,retry_interval=.25):
        ids=list(motor_ids)
        if enabled:
            if _motion_guard is not None and not _motion_guard():raise RuntimeError('控制已停止，拒绝使能')
            if status()['fault']:raise RuntimeError(status()['fault'])
            with self._bus_lock:
                self.write_desired_current(ids,np.array([self._current_limit_raw.get(i,0)*HLS.CURRENT_SCALE_MA for i in ids]))
                actual=self.read_goal_currents(ids)
                if any(actual.get(i) is None or actual[i]>_ceiling for i in ids):
                    raise RuntimeError('电流上限写入未获确认，拒绝使能')
        return original_torque(self,ids,enabled,min(max(retries,0),3),retry_interval)
    FeetechClient.set_torque_enabled=torque
    original_off=OrcaHand.disable_torque
    def off(self,*a,**kw):
        global _last_off,_off_fault
        try:
            write_failed=list(original_off(self,*a,**kw) or [])
            client=self.motor_client
            ids=kw.get('motor_ids') or (a[0] if a else None) or client.motor_ids
            if isinstance(client,FeetechClient) and client.is_connected:
                with client._bus_lock:
                    readings={i:client.packet_handler.read1ByteTxRx(i,HLS.TORQUE_ENABLE) for i in ids}
                _last_off=classify_stop(readings,write_failed,set(ids)==set(client.motor_ids))
            elif not isinstance(client,FeetechClient):
                _last_off={'time':time.time(),'confirmed':not write_failed,'failed_ids':write_failed}
            else:
                _last_off={'time':time.time(),'confirmed':False,'failed_ids':list(ids),'reason':'没有可读取的舵机连接'}
            if _last_off['confirmed']:_off_fault=None
            elif _last_off['failed_ids']:_off_fault='暂时无法确认舵机 '+str(_last_off['failed_ids'])+' 是否停止出力，请重新检查；若无法通信且可能仍在出力，请断开 12V 电源'
            return _last_off['failed_ids']
        except Exception as e:
            _last_off={'time':time.time(),'confirmed':False,'error':str(e)}
            _off_fault='停止状态读取失败：'+str(e)+'；请重新检查，若无法通信且可能仍在出力，请断开 12V 电源'
            raise
    OrcaHand.disable_torque=off
    original_tx=protocol_packet_handler.txRxPacket
    def tx(self,*a,**kw):
        try:return original_tx(self,*a,**kw)
        except BaseException:
            self.portHandler.is_using=False
            raise
    protocol_packet_handler.txRxPacket=tx
    for method in ('txPacket','rxPacket'):
        original=getattr(protocol_packet_handler,method)
        def guarded(self,*a,_original=original,**kw):
            try:return _original(self,*a,**kw)
            except BaseException:
                self.portHandler.is_using=False
                raise
        setattr(protocol_packet_handler,method,guarded)
    start_monitor(OrcaHand,FeetechClient)

# A single monitor reads existing clients under their bus lock. It never opens
# a port and also covers the hand owned by an official maintenance operation.
_hands = None
_telemetry = {'time':None,'temperatures':{},'valid':False}

def telemetry():
    data=dict(_telemetry)
    data['age_s']=None if data['time'] is None else time.time()-data['time']
    if data['age_s'] is None or data['age_s']>5:
        data['valid']=False;data['stale']=True
    return data

def reset_fault():
    global _fault,_fault_details,_off_fault
    if _last_off and _last_off.get('confirmed'):
        _fault=None
        _fault_details=None
        _off_fault=None
    elif _fault or _off_fault:
        raise RuntimeError('上次卸力没有确认，请先检查设备并重新执行停止卸力')

def start_monitor(Hand,Client):
    global _hands
    import weakref
    _hands=weakref.WeakSet()
    original_connect=Hand.connect
    def connect_hand(self,*a,**kw):
        result=original_connect(self,*a,**kw)
        if isinstance(self.motor_client,Client) and self.motor_client.is_connected:
            with _lock:_hands.add(self)
        return result
    Hand.connect=connect_hand
    def monitor():
        global _telemetry,_monitor_fault
        misses={};healthy={}
        while True:
            time.sleep(1)
            with _lock:hands=list(_hands)
            for hand in hands:
                c=hand.motor_client
                if c is None or not c.is_connected:continue
                problem=None;acquired=c._bus_lock.acquire(timeout=.15)
                try:
                    if not acquired:
                        misses[id(hand)]=misses.get(id(hand),0)+1
                        if misses[id(hand)]>=8:problem='串口长时间占用，监测已过期；请停止并检查设备'
                    else:
                        temps=c.read_temperature()
                        valid=len(temps)==len(c.motor_ids) and np.all(np.isfinite(temps)) and np.all(temps>0)
                        motors=getattr(c,'_console_temperatures',{})
                        alarms={i:m['alarm'] for i,m in motors.items() if m['alarm']}
                        missing=[str(i) for i,t in zip(c.motor_ids,temps) if not np.isfinite(t) or t<=0]
                        _telemetry={'time':time.time(),'valid':bool(valid),'temperatures':{str(i):float(v) for i,v in zip(c.motor_ids,temps) if np.isfinite(v) and v>0},'motors':motors,'missing_ids':missing,'alarms':alarms}
                        healthy[id(hand)]=healthy.get(id(hand),0)+1 if valid and not alarms and max(temps)<c.max_operating_temp_c else 0
                        if healthy[id(hand)]>=2:_monitor_fault=None
                        if alarms:problem='舵机报警：'+', '.join(f'{i} 号（状态码 0x{code:02X}）' for i,code in alarms.items())+'；已限制运动，请检查对应舵机'
                        misses[id(hand)]=0 if valid else misses.get(id(hand),0)+1
                        if len(temps) and np.any(np.asarray(temps)>=c.max_operating_temp_c):
                            check=c._read_temperature_per_motor_fallback()
                            details={'sync':_telemetry['temperatures'],'individual':{str(i):float(v) for i,v in zip(c.motor_ids,check)},'threshold':c.max_operating_temp_c,'time':time.time()}
                            logging.error('temperature threshold evidence: %s',details)
                            problem='温度读数触发阈值，已停止；请查看交叉核对记录'
                        if misses[id(hand)]>=5:problem='持续读不到舵机 '+', '.join(missing)+' 的温度，已限制运动；请检查连接'
                except Exception as e:
                    misses[id(hand)]=misses.get(id(hand),0)+1
                    if misses[id(hand)]>=5:problem='舵机监测通信失败：'+str(e)
                finally:
                    if acquired:c._bus_lock.release()
                if problem:
                    _monitor_fault=problem
                    hand._task_stop_event.set()
    threading.Thread(target=monitor,name='ConsoleSafetyMonitor',daemon=True).start()
