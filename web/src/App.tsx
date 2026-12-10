import { useCallback, useRef, useState } from "react";
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { angleAt, flexion } from "./lib/angles";
import { segmentReps } from "./lib/phase";

const L_SHOULDER = 11;
const L_ELBOW = 13;
const L_WRIST = 15;
const R_SHOULDER = 12;
const R_ELBOW = 14;
const R_WRIST = 16;

type Row = { t: number; flexL: number | null; flexR: number | null; visL: number; visR: number };

type Check = { name: string; ok: boolean; detail: string };

type Result = {
  done: true;
  action: "curl";
  frames: number;
  durationS: number;
  side: "left" | "right";
  sideVisibility: number;
  hiddenSideVisibility: number;
  reps: ReturnType<typeof segmentReps>;
  repCount: number;
  bottomFlex: number | null;
  topFlex: number | null;
  coverage: number | null;
  timing: { poseMs: number; seekMs: number; rulesMs: number; perFrameMs: number; totalMs: number };
  checks: Check[];
  error?: string;
};

const REFERENCE_ROM = 140;

function pickAngle(lms: any[], s: number, e: number, w: number, width: number, height: number): number | null {
  const a = lms[s];
  const b = lms[e];
  const c = lms[w];
  if (!a || !b || !c) return null;
  // Landmarks are normalized per axis; scale to pixels or the aspect ratio
  // distorts every angle.
  const interior = angleAt(
    { x: a.x * width, y: a.y * height },
    { x: b.x * width, y: b.y * height },
    { x: c.x * width, y: c.y * height },
  );
  return interior == null ? null : flexion(interior);
}

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [fileName, setFileName] = useState<string>("");
  const [videoUrl, setVideoUrl] = useState<string>("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState("选择一段侧面拍摄的弯举视频");
  const [result, setResult] = useState<Result | null>(null);
  const [codecs] = useState<Array<{ label: string; ok: boolean }>>(() => {
    const probe = document.createElement("video");
    const test = (mime: string) => probe.canPlayType(mime) !== "";
    return [
      { label: "H.264", ok: test('video/mp4; codecs="avc1.42E01E"') },
      { label: "HEVC", ok: test('video/mp4; codecs="hvc1"') || test('video/mp4; codecs="hev1"') },
      { label: "VP9", ok: test('video/webm; codecs="vp9"') },
      { label: "AV1", ok: test('video/mp4; codecs="av01.0.05M.08"') },
    ];
  });

  const onPick = useCallback((file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    setProgress(0);
    setStatus("已选择，点开始分析");
    setVideoUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
  }, []);

  const run = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !videoUrl || running) return;

    setRunning(true);
    setResult(null);
    setProgress(0);
    setStatus("加载姿态模型…");

    const startedAt = performance.now();
    try {
      const fileset = await FilesetResolver.forVisionTasks("/wasm");
      let landmarker: PoseLandmarker;
      try {
        landmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/models/pose_landmarker_lite.task", delegate: "GPU" },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.4,
          minPosePresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
        });
      } catch {
        landmarker = await PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: "/models/pose_landmarker_lite.task" },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.4,
          minPosePresenceConfidence: 0.4,
          minTrackingConfidence: 0.4,
        });
      }

      setStatus("逐帧提取骨架…");
      video.pause();

      const rows: Row[] = [];
      const frameTimes: number[] = [];
      const duration = video.duration || 0;
      const step = 1 / 30;
      let seekMs = 0;

      // Seek per frame instead of playing through: a synchronous 30 ms pose
      // call starves playback and drops frames.
      for (let t = 0; t < duration; t += step) {
        const seekStart = performance.now();
        video.currentTime = Math.min(t, Math.max(0, duration - 0.001));
        await new Promise<void>((resolve) => {
          if (Math.abs(video.currentTime - t) < 1e-3 && video.readyState >= 2 && rows.length === 0) {
            resolve();
            return;
          }
          video.addEventListener("seeked", () => resolve(), { once: true });
        });
        seekMs += performance.now() - seekStart;

        const t0 = performance.now();
        const res = landmarker.detectForVideo(video, Math.round(video.currentTime * 1000));
        frameTimes.push(performance.now() - t0);

        const lms = res.landmarks?.[0];
        if (lms) {
          const visL = Math.min(lms[L_SHOULDER].visibility, lms[L_ELBOW].visibility, lms[L_WRIST].visibility);
          const visR = Math.min(lms[R_SHOULDER].visibility, lms[R_ELBOW].visibility, lms[R_WRIST].visibility);
          rows.push({
            t: video.currentTime,
            flexL: pickAngle(lms, L_SHOULDER, L_ELBOW, L_WRIST, video.videoWidth, video.videoHeight),
            flexR: pickAngle(lms, R_SHOULDER, R_ELBOW, R_WRIST, video.videoWidth, video.videoHeight),
            visL,
            visR,
          });
        }
        setProgress(duration > 0 ? Math.min(1, video.currentTime / duration) : 0);
      }
      const poseMs = frameTimes.reduce((a, b) => a + b, 0);
      const sorted = [...frameTimes].sort((a, b) => a - b);
      const medianMs = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
      setStatus("计算指标…");

      landmarker.close();
      video.pause();

      const rulesStart = performance.now();
      const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
      const visL = mean(rows.map((r) => r.visL));
      const visR = mean(rows.map((r) => r.visR));
      const side: "left" | "right" = visL >= visR ? "left" : "right";
      const sideVisibility = Math.max(visL, visR);
      const hiddenSideVisibility = Math.min(visL, visR);

      const clean = rows.filter((r) => (side === "left" ? r.flexL : r.flexR) != null);
      const times = clean.map((r) => r.t);
      const flex = clean.map((r) => (side === "left" ? r.flexL : r.flexR) as number);
      const reps = segmentReps(times, flex, 25, 5);

      const bottomFlex = reps.length ? Math.min(...reps.map((r) => r.bottom)) : null;
      const topFlex = reps.length ? Math.max(...reps.map((r) => r.top)) : null;
      const coverage =
        bottomFlex != null && topFlex != null ? (topFlex - bottomFlex) / REFERENCE_ROM : null;

      const rulesMs = performance.now() - rulesStart;
      const totalMs = performance.now() - startedAt;

      const checks: Check[] = [
        { name: "检出帧数 ≥ 30", ok: rows.length >= 30, detail: `${rows.length} 帧` },
        { name: "工作侧可见度 ≥ 0.5", ok: sideVisibility >= 0.5, detail: sideVisibility.toFixed(2) },
        {
          name: "切出至少 1 次完整重复",
          ok: reps.length >= 1,
          detail: `${reps.length} 次`,
        },
        {
          name: "单帧姿态耗时 < 80ms",
          ok: medianMs < 80,
          detail: `${medianMs.toFixed(1)} ms/帧（中位）`,
        },
      ];

      const payload: Result = {
        done: true,
        action: "curl",
        frames: rows.length,
        durationS: duration,
        side,
        sideVisibility,
        hiddenSideVisibility,
        reps,
        repCount: reps.length,
        bottomFlex,
        topFlex,
        coverage,
        timing: {
          poseMs: Math.round(poseMs),
          seekMs: Math.round(seekMs),
          perFrameMs: Math.round(medianMs * 10) / 10,
          rulesMs: Math.round(rulesMs),
          totalMs: Math.round(totalMs),
        },
        checks,
      };

      (window as any).__fitcoach = payload;
      setResult(payload);
      setProgress(1);
      setStatus("完成");
    } catch (err: any) {
      const failed: Result = {
        done: true,
        action: "curl",
        frames: 0,
        durationS: 0,
        side: "left",
        sideVisibility: 0,
        hiddenSideVisibility: 0,
        reps: [],
        repCount: 0,
        bottomFlex: null,
        topFlex: null,
        coverage: null,
        timing: { poseMs: 0, seekMs: 0, rulesMs: 0, perFrameMs: 0, totalMs: 0 },
        checks: [{ name: "分析未完成", ok: false, detail: String(err?.message ?? err) }],
        error: String(err?.message ?? err),
      };
      (window as any).__fitcoach = failed;
      setResult(failed);
      setStatus("失败：" + (err?.message ?? err));
    } finally {
      setRunning(false);
    }
  }, [videoUrl, running]);

  const download = useCallback(() => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "fitcoach-analysis.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }, [result]);

  return (
    <main className="wrap">
      <header>
        <h1>FitCoach · M1 端上管线</h1>
        <p className="sub">视频不出浏览器；这里只验证「抽帧 → 骨架 → 指标」这条链的速度与稳定性。</p>
      </header>

      <section className="panel">
        <label className="pick">
          <input type="file" accept="video/*" onChange={(e) => onPick(e.target.files?.[0])} />
          <span>{fileName || "选择视频…"}</span>
        </label>

        <video ref={videoRef} src={videoUrl} muted playsInline preload="auto" className="preview" />

        <div className="row">
          <button onClick={run} disabled={!videoUrl || running}>
            {running ? "分析中…" : "开始分析"}
          </button>
          <button className="ghost" onClick={download} disabled={!result}>
            下载 JSON
          </button>
        </div>

        <div className="bar" aria-hidden={!running}>
          <div style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        <p className="status">{status}</p>

        <div className="codecs" aria-label="本机解码能力">
          {codecs.map((c) => (
            <span key={c.label} className={c.ok ? "ok" : "bad"}>
              {c.label} {c.ok ? "✓" : "✗"}
            </span>
          ))}
        </div>
      </section>

      {result && (
        <section className="panel">
          <h2>结果</h2>
          <dl className="grid">
            <div><dt>帧数</dt><dd>{result.frames}</dd></div>
            <div><dt>时长</dt><dd>{result.durationS.toFixed(2)}s</dd></div>
            <div><dt>工作侧</dt><dd>{result.side === "left" ? "左（近侧）" : "右（近侧）"}</dd></div>
            <div><dt>可见度</dt><dd>{result.sideVisibility.toFixed(2)}</dd></div>
            <div><dt>重复次数</dt><dd>{result.repCount}</dd></div>
            <div><dt>底部</dt><dd>{result.bottomFlex == null ? "—" : `${result.bottomFlex.toFixed(1)}°`}</dd></div>
            <div><dt>顶部</dt><dd>{result.topFlex == null ? "—" : `${result.topFlex.toFixed(1)}°`}</dd></div>
            <div><dt>覆盖参考行程</dt><dd>{result.coverage == null ? "—" : `${Math.round(result.coverage * 100)}%`}</dd></div>
          </dl>

          <h3>耗时</h3>
          <dl className="grid">
            <div><dt>姿态</dt><dd>{result.timing.poseMs} ms</dd></div>
            <div><dt>规则</dt><dd>{result.timing.rulesMs} ms</dd></div>
            <div><dt>每帧</dt><dd>{result.timing.perFrameMs} ms</dd></div>
            <div><dt>总计</dt><dd>{result.timing.totalMs} ms</dd></div>
          </dl>

          <h3>自检</h3>
          <ul className="checks">
            {result.checks.map((c) => (
              <li key={c.name} className={c.ok ? "ok" : "bad"}>
                <span>{c.ok ? "✓" : "✗"}</span> {c.name} · {c.detail}
              </li>
            ))}
          </ul>

          {result.reps.length > 0 && (
            <>
              <h3>每次重复</h3>
              <table>
                <thead>
                  <tr><th>#</th><th>底部</th><th>顶部</th><th>上举</th><th>下放</th></tr>
                </thead>
                <tbody>
                  {result.reps.map((r, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td>{r.bottom.toFixed(1)}°</td>
                      <td>{r.top.toFixed(1)}°</td>
                      <td>{r.upSeconds.toFixed(2)}s</td>
                      <td>{r.downSeconds ? `${r.downSeconds.toFixed(2)}s` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}
    </main>
  );
}