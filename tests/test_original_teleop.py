import json,time
import pytest
from console import original_teleop as launch

@pytest.mark.parametrize("source,dry_run,video_wrist",[("mediapipe",False,False),("mediapipe",True,True),("mediapipe",False,True)])
def test_runner_executes_official_cli_without_bridge(tmp_path,monkeypatch,source,dry_run,video_wrist):
    root=tmp_path/'console';(root/'runtime').mkdir(parents=True)
    state=root/'runtime/original-teleop.json'
    monkeypatch.setattr(launch,'ROOT',root)
    monkeypatch.setattr(launch,'STATE',state)
    monkeypatch.setattr(launch.signal,'signal',lambda *a:None)
    monkeypatch.setenv('PYTHONPATH','must-not-reach-official')
    launch.save(state,{'phase':'starting','started_at':time.time(),'source':source,'dry_run':dry_run,'video_wrist':video_wrist})
    calls=[]
    class Process:
        pid=123
        def __init__(self,argv,**kw):calls.append((argv,kw))
        def wait(self):return 0
    monkeypatch.setattr(launch.subprocess,'Popen',Process)
    launch.run()
    argv,kwargs=calls[0]
    assert argv[:4]==[str(launch.REPO/'.venv/bin/python'),str(root/'scripts/official_teleop.py'),'--model_path',str(launch.CONFIG)]
    assert argv[argv.index('--source')+1]==source
    assert ('--dry-run' in argv)==dry_run
    assert '--video-wrist' not in argv
    assert 'ORCA_WEB_TELEOP_DIR' not in kwargs['env']
    assert ('--show-video' in argv)==(source=='mediapipe')
    assert kwargs['env']['ORCA_HOME']==str(root/'runtime/orca')
    assert 'PYTHONPATH' not in kwargs['env']
    assert kwargs['start_new_session']
    assert json.loads(state.read_text())['phase']=='finished'
    launch.run()
    assert len(calls)==1  # clicking the .command again cannot restart an ended request


def test_repo_path_override(tmp_path):
    root=tmp_path/'console'
    (root/'runtime').mkdir(parents=True)
    assert launch.teleop_repo(root)==tmp_path/'upstream-2026-12-01/orca_teleop'
    setting=root/'runtime/teleop-path.txt'
    setting.write_text('../official teleop\n')
    assert launch.teleop_repo(root)==tmp_path/'official teleop'
    setting.write_text(str(tmp_path/'other'))
    assert launch.teleop_repo(root)==tmp_path/'other'
