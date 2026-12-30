"""Generate a new, uncalibrated V2.1 right-hand profile without touching any device."""
from pathlib import Path
from tempfile import TemporaryDirectory
import yaml
from orca_core.hand_config import write_standalone_config

def initialize(folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    if any(folder.iterdir()):
        raise FileExistsError("配置目录已有文件，拒绝覆盖。请保留原有校准数据。")
    with TemporaryDirectory() as tmp:
        path = write_standalone_config(tmp, model_version="v2", model_name="orcahand-right")
        data = yaml.safe_load(Path(path).read_text())
    data["hardware_version"] = 21
    dest = folder / "config.yaml"
    with dest.open("x", encoding="utf-8") as stream:
        yaml.safe_dump(data, stream, sort_keys=False)
    return dest

if __name__ == "__main__":
    print(initialize(Path(__file__).resolve().parents[1] / "runtime/models/v2/orcahand-right"))
    print("已生成未校准的右手 V2.1 配置。请核对硬件，不会自动连接。")
