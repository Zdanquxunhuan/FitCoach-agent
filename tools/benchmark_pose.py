"""Run from repo root with python -m tools.benchmark_pose VIDEO."""
from contextlib import redirect_stdout
import json
import sys
from pathlib import Path
from service.main import analyze

if __name__ == "__main__":
    for name in ["pose_landmarker_lite.task", "full-v1.task", "rtmpose-m.onnx"]:
        for path in sys.argv[1:]:
            try:
                with redirect_stdout(sys.stderr):
                    data = analyze(path, "auto", str(Path(".spike/models",name).resolve()))
                result = {k:data[k] for k in ("action","rep_count","quality","timing_ms","reps")}
            except Exception as exc:
                result = {"error":str(exc)}
            print(json.dumps({"model":name,"file":Path(path).name,**result},ensure_ascii=False),flush=True)
