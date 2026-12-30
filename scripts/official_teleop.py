"""Run the official CLI with an explicit calibration file and no implicit calibration.

Finger retargeting and motion use the unmodified upstream implementation.
This adapter uses Core's
public calibration_path API to keep the console and teleop on the same file.
"""
from pathlib import Path
from orca_core import OrcaHand
from orca_teleop import cli

class CalibratedHand(OrcaHand):
    def init_joints(self,*args,**kwargs):
        if not self.is_calibrated():
            raise RuntimeError('校准缺失或与配置不匹配。请先在控制台完成校准；遥操不会自动校准。')
        return super().init_joints(*args,**kwargs)

class ConsoleSink(cli.OrcaHandSink):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,**kwargs)
        model=Path(self._model_path)
        self._hand=CalibratedHand(str(model),calibration_path=str(model.with_name('calibration.yaml')))

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description="ORCA 右手摄像头遥操作",allow_abbrev=False)
    parser.add_argument("--source",choices=["mediapipe"],default="mediapipe")
    parser.add_argument("--model_path",required=True)
    parser.add_argument("--hand",choices=["right"],default="right")
    for flag in ("--viewer","--show-video","--dry-run"):
        parser.add_argument(flag,action="store_true")
    parser.parse_args()
    cli.OrcaHandSink=ConsoleSink
    cli.teleop_hand()
