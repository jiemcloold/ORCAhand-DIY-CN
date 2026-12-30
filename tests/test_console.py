import shutil,time
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from console.app import create_app
from console.state import ROOT,ConsoleState
SAMPLE=ROOT/'vendor/ui/orca_ui/mock/model/config.yaml'
from console import safety
@pytest.fixture
def client(tmp_path):
    cfg=tmp_path/'config';cfg.mkdir()
    for p in SAMPLE.parent.glob('*.yaml'):shutil.copy2(p,cfg/p.name)
    a=create_app(mock=True,config=cfg/'config.yaml',runtime=tmp_path/'runtime')
    with TestClient(a) as c:
        c.headers['x-console-token']=c.get('/api/console/bootstrap').json()['token']
        c.headers['x-console-page']='test-owner-page'
        assert c.post('/api/console/heartbeat',json={'page':'test-owner-page'}).json()['owner']
        for _ in range(100):
            if c.get('/api/status').json()['state']=='connected':break
            time.sleep(.02)
        yield c,a

def test_origin_owner_and_stop(client):
    c,a=client
    assert c.post('/api/torque/enable',headers={'origin':'http://evil.test'}).status_code==403
    assert not c.post('/api/console/heartbeat',json={'page':'second-readonly-page'}).json()['owner']
    assert c.post('/api/torque/enable',headers={'x-console-page':'second-readonly-page'}).status_code==409
    r=c.post('/api/estop',headers={'x-console-page':'second-readonly-page'})
    assert r.status_code==200
    assert 'torque_disabled' in r.json()['report']

def test_backup_and_fingerprint(client):
    c,a=client
    assert c.get('/api/console/health').json()['calibration']['complete']
    b=c.post('/api/console/backup',json={}).json()['id']
    cfg=a.state.console.config.parent/'calibration.yaml';cfg.write_text(cfg.read_text()+'\n# changed\n')
    assert c.get('/api/console/health').json()['calibration']['changed']
    assert c.post('/api/console/restore',json={'id':b}).status_code==409
    assert c.post('/api/console/restore',json={'id':b},headers={'x-console-confirm':'yes'}).status_code==200
    assert not c.get('/api/console/health').json()['calibration']['changed']

def test_task_exclusion_and_cancel(client):
    c,a=client
    r=c.post('/api/operation/stress_test/start',json={'params':{'duration_s':5}})
    assert r.status_code==200,r.text
    assert c.post('/api/operation/stress_test/start',json={'params':{}}).status_code==409
    assert c.post('/api/joints/neutral',json={}).status_code==409
    assert c.post('/api/operation/input',json={'value':'continue'},headers={'x-console-run':'old-run'}).status_code==409
    assert c.post('/api/estop').status_code==200

def test_heartbeat_expiry_stops(client):
    c,a=client
    assert c.post('/api/operation/stress_test/start',json={'params':{'duration_s':5}}).status_code==200
    a.state.console.deadline=time.monotonic()-1
    for _ in range(100):
        if a.state.console.stop_report and a.state.console.owner is None:break
        time.sleep(.05)
    assert '10 秒' in a.state.console.stop_report['reason']
    assert a.state.console.owner is None

def test_current_confirmation(client):
    c,a=client
    safety.set_ceiling(900)
    assert c.post('/api/control/max_current',json={'ma':1100}).status_code==409
    assert safety.status()['current_ceiling_ma']==900

def test_ws_auth(client):
    c,a=client
    from starlette.websockets import WebSocketDisconnect
    with pytest.raises(WebSocketDisconnect):
        with c.websocket_connect('/ws'):pass

def test_current_driver_paths():
    import numpy as np
    from orca_core.hardware.feetech_client import FeetechClient
    from orca_core.hardware.feetech_registers import HLS
    safety.set_ceiling(900)
    c=object.__new__(FeetechClient);c.motor_ids=[1,2];c._current_ceiling_raw={1:1000,2:1000};c._current_limit_raw={1:1000,2:20}
    plan=c._goal_current_plan([1,2],np.array([1600,60]))
    assert plan[1]*HLS.CURRENT_SCALE_MA<=900
    assert plan[2]*HLS.CURRENT_SCALE_MA<=60
    from orca_core.hardware.feetech.protocol_packet_handler import protocol_packet_handler
    c.packet_handler=protocol_packet_handler(None,0)
    c._current_bytes(1)
    assert c._current_limit_raw[1]*HLS.CURRENT_SCALE_MA<=900
    with pytest.raises(ValueError):c._goal_current_plan([1],np.array([-1]))

def test_packet_exception_releases_busy(monkeypatch):
    from orca_core.hardware.feetech.protocol_packet_handler import protocol_packet_handler
    class Port:
        is_using=False
        def clearPort(self):raise OSError('simulated unplug')
    p=Port();handler=protocol_packet_handler(p,0)
    try:handler.txPacket([255,255,1,2,1,0])
    except Exception:pass
    assert p.is_using is False

def test_config_change_blocks_motion_until_reload(client):
    c,a=client
    cfg=a.state.console.config.parent/'calibration.yaml'
    cfg.write_text(cfg.read_text()+'\n# external calibration update\n')
    r=c.post('/api/torque/enable')
    assert r.status_code==409
    assert '重新加载' in r.json()['detail']
    assert a.state.console.loaded==a.state.console.fingerprint()

def test_mock_maintenance_input_and_backup(client):
    c,a=client
    r=c.post('/api/operation/tension/start',json={'params':{'move_motors':False,'offset_deg':0,'step_duration_s':.02}})
    assert r.status_code==200,r.text
    rid=r.json()['operation']['run_id']
    for _ in range(100):
        op=c.get('/api/operation').json()['operation']
        if op['state']=='awaiting_input':break
        time.sleep(.02)
    assert op['state']=='awaiting_input',op
    assert len(c.get('/api/console/backups').json())==1
    assert c.post('/api/operation/input',json={'value':op['awaiting']['options'][-1]},headers={'x-console-run':rid}).status_code==200
    c.post('/api/estop')

def test_record_save_versus_cancel(client):
    c,a=client
    def start(name):
        r=c.post('/api/operation/record/start',json={'params':{'name':name,'mode':'motor_waypoints'}})
        assert r.status_code==200,r.text
        run=r.json()['operation']['run_id']
        for _ in range(100):
            op=c.get('/api/operation').json()['operation']
            if op['state']=='awaiting_input':break
            time.sleep(.01)
        return run
    run=start('cancelled-recording')
    c.post('/api/estop')
    assert not a.state.service.library.trajectory_exists('cancelled-recording')
    run=start('saved-recording')
    c.headers['x-console-run']=run
    assert c.post('/api/operation/input',json={'value':'Capture'}).status_code==200
    time.sleep(.1)
    assert c.post('/api/operation/input',json={'value':'Stop & save'}).status_code==200
    for _ in range(100):
        if a.state.service.library.trajectory_exists('saved-recording'):break
        time.sleep(.02)
    assert a.state.service.library.trajectory_exists('saved-recording')


def test_thermal_fault_triggers_stop(client,monkeypatch):
    c,a=client
    monkeypatch.setattr(safety,'_fault',None)
    assert c.post('/api/torque/enable').status_code==200
    safety.latch('模拟温度达到阈值')
    for _ in range(100):
        if a.state.console.stop_report:break
        time.sleep(.02)
    assert a.state.console.stop_report['reason']=='模拟温度达到阈值'
    assert not a.state.service.supervisor.status().torque_enabled

def test_failed_unload_is_not_success(client,monkeypatch):
    c,a=client
    def fail(*args,**kwargs):raise OSError('模拟 USB 断开')
    monkeypatch.setattr(a.state.service.session.hand,'disable_torque',fail)
    report=c.post('/api/estop').json()['report']
    assert report['torque_disabled'] is False
    assert '模拟 USB 断开' in report['torque_error']


def test_empty_json_post_from_browser(client):
    c,a=client
    r=c.post('/api/reconnect',headers={'content-type':'application/json'})
    assert r.status_code==200,r.text

def test_temperature_reads_checked_individual_packets(monkeypatch):
    """Sync noise must not enter monitoring; real heat and read failure survive."""
    import threading
    from orca_core.hardware.feetech_client import FeetechClient
    c=object.__new__(FeetechClient);c.motor_ids=[1,2,3];c._bus_lock=threading.RLock()
    monkeypatch.setattr(c,'check_connected',lambda:None)
    monkeypatch.setattr(c,'_flush_input_buffer',lambda:None)
    monkeypatch.setattr(c,'_sync_read',lambda *a:pytest.fail('must use checked individual temperature packets'))
    class Packets:
        def read1ByteTxRx(self,mid,addr):
            return {1:(45,0,0),2:(75,0,0),3:(0,-1,0)}[mid]
    c.packet_handler=Packets()
    assert c.read_temperature().tolist()==[45,75,0]

def test_browser_teleop_disabled(client):
    c,a=client
    assert a.state.teleop is None
    assert c.post('/api/console/camera/frame',content=b'test').status_code in (404,405)
    for url in ('start','engage','cameras/scan'):
        response=c.post('/api/teleop/'+url,json={'source':'mediapipe','mode':'managed','config':{}})
        assert response.status_code in (404,405,503),response.text

@pytest.mark.parametrize('payload',[{}, {'dry_run':True}, {'dry_run':False}])
def test_mock_rejects_external_program(client,monkeypatch,payload):
    c,a=client
    monkeypatch.setattr(a.state.original_teleop,'start',lambda **kw:pytest.fail('external launch'))
    assert c.post('/api/console/original-teleop/start',json=payload).status_code==409

def test_fresh_profile(tmp_path):
    from scripts.init_config import initialize
    folder=tmp_path/'new'
    config=initialize(folder)
    with pytest.raises(FileExistsError):initialize(folder)
    status=ConsoleState(config,tmp_path/'state').calibration()
    assert not status['complete'] and not status['error']
    assert not (folder/'calibration.yaml').exists()

def test_reconnect_allowed_with_unconfirmed_stop_but_motion_stays_blocked(client,monkeypatch):
    c,a=client
    monkeypatch.setattr(safety,'_fault','上次卸力未确认')
    monkeypatch.setattr(safety,'_last_off',{'confirmed':False})
    r=c.post('/api/reconnect',json={})
    assert r.status_code==200,r.text
    assert safety.status()['fault']=='上次卸力未确认'
    assert c.post('/api/torque/enable',json={}).status_code==409


def test_stop_readback_distinguishes_alarm_from_enabled():
    r=safety.classify_stop({10:(0,0,8),13:(0,0,0)},write_failed=[10])
    assert r['confirmed'] is True
    assert r['motors']['10']['alarm']==8
    assert r['motors']['10']['torque_enabled'] is False
    assert r['write_failed_ids']==[10]
    r=safety.classify_stop({10:(1,0,8),13:(0,-1,0)})
    assert r['confirmed'] is False and r['failed_ids']==[10,13]
    assert r['motors']['13']['torque_enabled'] is None
    assert not safety.classify_stop({})['confirmed']
    assert not safety.classify_stop({10:(0,0,0)},all_motors=False)['confirmed']


def test_historical_failure_is_not_a_current_fault(tmp_path):
    state=ConsoleState(SAMPLE,tmp_path)
    state.audit('stop',{'torque_disabled':False,'requested_at':123})
    restored=ConsoleState(SAMPLE,tmp_path)
    assert restored.stop_report is None
    assert restored.previous_stop_report['requested_at']==123


def test_local_stop_preserves_official_route(client,monkeypatch):
    c,a=client
    calls=[]
    monkeypatch.setattr(a.state.service,'estop',lambda: (_ for _ in ()).throw(AssertionError('must not globally stop')))
    monkeypatch.setattr(a.state.operations,'stop',lambda **kw: calls.append(kw) or True)
    response=c.post('/api/operation/stop',json={})
    assert response.status_code==200,response.text
    assert calls==[{}]
    # Restore before lifespan shutdown, which correctly performs a global stop.
    monkeypatch.undo()


def test_temperature_keeps_good_values_and_alarm(client,monkeypatch):
    import threading
    from orca_core.hardware.feetech_client import FeetechClient
    c=object.__new__(FeetechClient);c.motor_ids=[1,10,13];c._bus_lock=threading.RLock()
    monkeypatch.setattr(c,'check_connected',lambda:None)
    monkeypatch.setattr(c,'_log_status_error',lambda *a:None)
    class Packets:
        def read1ByteTxRx(self,mid,addr):return {1:(45,0,0),10:(46,0,8),13:(0,-1,0)}[mid]
    c.packet_handler=Packets()
    assert c.read_temperature().tolist()==[45,46,0]
    assert c._console_temperatures['10']['alarm']==8
    assert c._console_temperatures['13']['temperature'] is None


def test_recheck_does_not_clear_unrelated_fault(client,monkeypatch):
    c,a=client
    monkeypatch.setattr(safety,'_monitor_fault','舵机过热')
    r=c.post('/api/console/recheck-stop',json={})
    assert r.status_code==200,r.text
    assert r.json()['report']['torque_disabled'] is True
    assert r.json()['safety']['fault']=='舵机过热'
    assert c.post('/api/torque/enable',json={}).status_code==409


def test_fault_reboot_requires_confirmed_stop_and_does_not_enable(client,monkeypatch):
    c,a=client
    monkeypatch.setattr(safety,'_monitor_fault','舵机报警 0x08')
    calls=[]
    def reboot(mid):
        assert a.state.service.supervisor.status().torque_enabled is False
        calls.append(mid)
        return {'motor_id':mid,'hardware_error':0}
    monkeypatch.setattr(a.state.service,'reboot_motor',reboot)
    assert c.post('/api/motors/10/reboot',json={}).status_code==200
    assert calls==[10]
    monkeypatch.setattr(a.state.service,'estop',lambda:{'torque_disabled':False})
    assert c.post('/api/motors/13/reboot',json={}).status_code==409
    assert calls==[10]


def test_new_measurement_only_calibration_is_accepted(client):
    import yaml
    c,a=client
    p=a.state.console.config.with_name('calibration.yaml')
    data=yaml.safe_load(p.read_text())
    data.pop('joint_to_motor_ratios',None)
    p.write_text(yaml.safe_dump(data))
    assert c.get('/api/console/health').json()['calibration']['complete']
    # Upstream mocks intentionally own temporary calibration files.
    assert a.state.service.session.hand.is_calibrated()


def test_explicit_calibration_survives_real_supervisor_disconnect_without_hardware(tmp_path):
    from orca_ui.hand.sessions import _build_hand
    config_dir=tmp_path/'orcahand-right';config_dir.mkdir()
    for p in SAMPLE.parent.glob('*.yaml'):shutil.copy2(p,config_dir/p.name)
    app=create_app(mock=False,config=config_dir/'config.yaml',runtime=tmp_path/'runtime')
    supervisor=app.state.service.supervisor
    supervisor._forget_hand()
    hand=_build_hand(supervisor._settings,supervisor.config,False,False)
    assert Path(hand.config.calibration_path)==config_dir/'calibration.yaml'
    assert hand.is_calibrated()
    assert not hand.is_connected()


@pytest.mark.parametrize("payload", [{"source":"unsupported"}, {"dry_run":"false"}])
def test_reject_invalid_camera_request_before_handoff(client,monkeypatch,payload):
    c,a=client
    supervisor=a.state.service.supervisor
    with monkeypatch.context() as patch:
        patch.setattr(supervisor,"disconnect",lambda: pytest.fail("unexpected serial handoff"))
        patch.setattr(a.state.original_teleop,"start",lambda **kw: pytest.fail("unexpected launch"))
        assert c.post("/api/console/original-teleop/start",json=payload).status_code==422

def test_isolated_mock_uses_packaged_sample(tmp_path):
    app=create_app(mock=True,runtime=tmp_path)
    assert app.state.console.config.parent==tmp_path/'sample'
    assert app.state.console.config.read_bytes()==SAMPLE.read_bytes()
    assert app.state.console.calibration()['complete']

def test_handoff_releases_mock_session_and_blocks_other_controls(client,monkeypatch):
    # Exercise only the handoff code. The running supervisor stays simulated.
    from console import original_teleop
    from types import SimpleNamespace
    c,a=client
    with monkeypatch.context() as m:
        folder=a.state.console.runtime
        repo=folder/'repo'
        for path in [repo/'.venv/bin/python',folder/'vendor/models/v2/models/urdf/orcahand_right.urdf']:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.touch()
        m.setattr(original_teleop,'ROOT',folder)
        m.setattr(original_teleop,'REPO',repo)
        calls=[]
        def launch(argv,**kwargs):
            assert a.state.service.session is None
            calls.append(argv)
            return SimpleNamespace(returncode=0,stderr='')
        m.setattr(original_teleop.subprocess,'run',launch)
        a.state.service.supervisor.disconnect()
        assert a.state.original_teleop.start(dry_run=True)['phase']=='starting'
        assert calls==[['/usr/bin/open','-a','Terminal',str(original_teleop.COMMAND)]]
        for url in ['/api/reconnect','/api/torque/enable']:
            assert c.post(url,json={}).status_code==409
        a.state.original_teleop.stop()
