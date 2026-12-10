import cv2
import os

video_path = r"F:\xwechat_files\wxid_ggtzfmfdw4kx21_f8c2\temp\RWTemp\2026-12\eeacee4d965f836fe1e98ddfe986648c\f5830966084f35d7d67e0414ffdddd0f.mp4"
output_dir = r"F:\myproject\FitCoach-agent\frames"
os.makedirs(output_dir, exist_ok=True)

cap = cv2.VideoCapture(video_path)
fps = cap.get(cv2.CAP_PROP_FPS)
total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
duration = total_frames / fps if fps > 0 else 0
width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

print(f"Video info: {width}x{height}, {fps:.1f} FPS, {total_frames} frames, {duration:.2f}s duration")

# Extract frames at regular intervals - aim for 10 key frames
num_frames = 10
if total_frames < num_frames:
    num_frames = total_frames

frame_indices = [int(i * total_frames / num_frames) for i in range(num_frames)]

saved = []
for idx in frame_indices:
    cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
    ret, frame = cap.read()
    if ret:
        out_path = os.path.join(output_dir, f"frame_{idx:04d}.png")
        cv2.imwrite(out_path, frame)
        saved.append(out_path)
        print(f"Saved frame {idx} -> {out_path}")

cap.release()
print(f"\nTotal saved: {len(saved)} frames")
