"""Web adapters for the official stress_test/check_motor sequence; leased bus."""
import time
import numpy as np
from orca_core.demo_poses import load_demo_poses
from orca_ui.hand.operations.base import Operation
from orca_ui.hand.operations import hand_ops
from orca_ui.hand.service import ServiceError

class MotorOperation(Operation):
    def __init__(self,params):super().__init__(params);self.hand=None
    @classmethod
    def validate(cls,service,params):
        if not service.session or not service.session.caps.motors:raise ServiceError('请先连接机械手')
        duration=float(params.get('duration_s',30))
        if not 1<=duration<=600:raise ServiceError('测试时间须为 1–600 秒')
        return {**params,'duration_s':duration}
    def request_stop(self,ctx):
        if self.hand is not None:hand_ops.request_stop(self.hand)
    def run(self,ctx):
        if ctx.settings.mock:
            for i in range(10):
                ctx.check_stop();ctx.set_progress(i/10,"模拟测试，不访问串口");ctx.sleep(self.params["duration_s"]/10)
            return {"mock":True}
        supervisor=ctx.service.supervisor
        lease=supervisor.enter_maintenance(self.kind)
        try:
            ctx.check_stop()
            self.hand=hand_ops.build_maintenance_hand(supervisor.config,ctx.stop_event,motor_port=lease.presence.motor_port if lease.presence else None)
            ctx.check_stop()
            if not self.hand.is_calibrated():raise RuntimeError('校准不完整，禁止自动校准')
            return self.execute(ctx,self.hand)
        finally:
            if self.hand is not None:
                try:hand_ops.torque_off(self.hand)
                finally:hand_ops.disconnect(self.hand)
            self.hand=None;supervisor.exit_maintenance()

class StressOperation(MotorOperation):
    kind='stress_test'
    def execute(self,ctx,hand):
        from orca_core.constants import NUM_STEPS, STEP_SIZE
        hand.init_joints()
        poses=load_demo_poses()['main'].pose_fractions
        targets=[hand.pose_from_fractions(poses[k]) for k in ('open_hand','power_grasp')]
        t0=time.monotonic();cycles=0
        ctx.log('官方张开／抓握循环；每次移动前读取温度，达到驱动阈值则结束。')
        while time.monotonic()-t0<self.params['duration_s']:
            for target in targets:
                ctx.check_stop()
                temps=hand.get_motor_temp(as_dict=True)
                if not temps or len(temps)<17:raise RuntimeError('温度读取不完整，停止测试')
                if max(temps.values())>=hand.motor_client.max_operating_temp_c:raise RuntimeError('达到温度阈值，停止测试')
                ctx.set_extra({'temperatures':temps,'cycles':cycles})
                hand.set_joint_positions(target,num_steps=NUM_STEPS,step_size=STEP_SIZE)
                ctx.sleep(float(self.params.get('hold',2)))
            cycles+=1;ctx.set_progress(min(1,(time.monotonic()-t0)/self.params['duration_s']),f'完成 {cycles} 轮')
        return {'cycles':cycles}

class CheckMotorOperation(MotorOperation):
    kind='check_motor'
    @classmethod
    def validate(cls,service,params):
        p=super().validate(service,params);i=int(p.get('motor_id',2));span=float(p.get('span',.1))
        if i not in {abs(v) for v in service.supervisor.config.joint_to_motor_map.values()}:raise ServiceError('无效舵机 ID')
        if not .01<=span<=.3:raise ServiceError('测试半幅须为 0.01–0.3 弧度')
        return {**p,'motor_id':i,'span':span}
    def execute(self,ctx,hand):
        i=self.params['motor_id'];span=self.params['span']
        hand.disable_torque();start=float(hand.get_motor_pos(as_dict=True)[i])
        hand.write_motor_pos([i],np.array([start]));hand.enable_torque([i])
        t0=time.monotonic();target=start;step=min(.1,span)
        while time.monotonic()-t0<self.params['duration_s']:
            ctx.check_stop();target+=step
            if not start-span<=target<=start+span:target=min(max(target,start-span),start+span);step=-step
            hand.write_motor_pos([i],np.array([target]));pos=hand.get_motor_pos(as_dict=True)[i]
            ctx.set_extra({'motor_id':i,'position_rad':float(pos),'target_rad':target});ctx.sleep(.2)
        return {'motor_id':i}
