import cv2
import numpy as np
import os

video_path = r"F:\xwechat_files\wxid_ggtzfmfdw4kx21_f8c2\temp\RWTemp\2026-12\eeacee4d965f836fe1e98ddfe986648c\f5830966084f35d7d67e0414ffdddd0f.mp4"
output_dir = r"F:\myproject\FitCoach-agent\analysis"
os.makedirs(output_dir, exist_ok=True)

cap = cv2.VideoCapture(video_path)
fps = cap.get(cv2.CAP_PROP_FPS)
total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

print(f"=== VIDEO INFO ===")
print(f"Resolution: {width}x{height}")
print(f"FPS: {fps}")
print(f"Total frames: {total_frames}")
print(f"Duration: {total_frames/fps:.2f}s")
print()

# Analyze each frame
frame_data = []
prev_gray = None

for frame_idx in range(total_frames):
    ret, frame = cap.read()
    if not ret:
        break
    
    # Convert to grayscale for motion analysis
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    
    # Calculate optical flow if we have a previous frame
    motion_magnitude = 0
    if prev_gray is not None:
        flow = cv2.calcOpticalFlowFarneback(prev_gray, gray, None, 0.5, 3, 15, 3, 5, 1.2, 0)
        motion_magnitude = np.sqrt(flow[..., 0]**2 + flow[..., 1]**2).mean()
    
    # Detect bright/colored regions (potential equipment like dumbbells)
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    
    # Detect skin tones
    lower_skin = np.array([0, 20, 70], dtype=np.uint8)
    upper_skin = np.array([20, 255, 255], dtype=np.uint8)
    skin_mask = cv2.inRange(hsv, lower_skin, upper_skin)
    skin_area = np.sum(skin_mask > 0)
    
    # Detect bright objects (potential metallic equipment)
    bright_mask = cv2.inRange(gray, 200, 255)
    bright_area = np.sum(bright_mask > 0)
    
    # Calculate center of mass for bright regions
    bright_center = (0, 0)
    if bright_area > 100:
        moments = cv2.moments(bright_mask)
        if moments["m00"] > 0:
            bright_center = (int(moments["m10"] / moments["m00"]), int(moments["m01"] / moments["m00"]))
    
    # Calculate overall brightness
    avg_brightness = gray.mean()
    
    frame_data.append({
        'frame': frame_idx,
        'time': frame_idx / fps,
        'motion': motion_magnitude,
        'skin_area': skin_area,
        'bright_area': bright_area,
        'bright_center': bright_center,
        'avg_brightness': avg_brightness
    })
    
    prev_gray = gray

cap.release()

# Analyze movement patterns
print("=== MOVEMENT ANALYSIS ===")
motions = [f['motion'] for f in frame_data]
print(f"Average motion: {np.mean(motions):.2f}")
print(f"Max motion: {np.max(motions):.2f} at frame {np.argmax(motions)} ({np.argmax(motions)/fps:.2f}s)")
print(f"Min motion: {np.min(motions):.2f} at frame {np.argmin(motions)} ({np.argmin(motions)/fps:.2f}s)")
print()

# Detect movement phases
print("=== MOVEMENT PHASES ===")
motion_threshold = np.mean(motions) * 1.5
high_motion_frames = [f for f in frame_data if f['motion'] > motion_threshold]
if high_motion_frames:
    print(f"High motion phases detected at:")
    for f in high_motion_frames[:10]:  # Show first 10
        print(f"  Frame {f['frame']} ({f['time']:.2f}s) - motion: {f['motion']:.2f}")
print()

# Analyze bright object movement (potential equipment tracking)
print("=== EQUIPMENT DETECTION ===")
bright_centers = [f['bright_center'] for f in frame_data if f['bright_area'] > 100]
if len(bright_centers) > 2:
    centers_array = np.array(bright_centers)
    x_range = np.max(centers_array[:, 0]) - np.min(centers_array[:, 0])
    y_range = np.max(centers_array[:, 1]) - np.min(centers_array[:, 1])
    print(f"Bright objects detected in {len(bright_centers)} frames")
    print(f"Horizontal movement range: {x_range:.0f} pixels")
    print(f"Vertical movement range: {y_range:.0f} pixels")
    
    # Determine movement direction
    if y_range > x_range:
        print("Primary movement: VERTICAL (up-down)")
    else:
        print("Primary movement: HORIZONTAL (side-to-side)")
print()

# Save detailed analysis
with open(os.path.join(output_dir, 'frame_analysis.txt'), 'w', encoding='utf-8') as f:
    f.write("Frame-by-frame analysis:\n")
    f.write("Frame,Time(s),Motion,SkinArea,BrightArea,BrightCenterX,BrightCenterY,AvgBrightness\n")
    for fd in frame_data:
        f.write(f"{fd['frame']},{fd['time']:.3f},{fd['motion']:.3f},{fd['skin_area']},{fd['bright_area']},{fd['bright_center'][0]},{fd['bright_center'][1]},{fd['avg_brightness']:.1f}\n")

print(f"Detailed analysis saved to: {output_dir}/frame_analysis.txt")

# Try to identify the exercise type based on movement patterns
print("\n=== EXERCISE IDENTIFICATION ===")
# Analyze vertical vs horizontal movement
if len(bright_centers) > 2:
    centers_array = np.array(bright_centers)
    y_movement = np.std(centers_array[:, 1])
    x_movement = np.std(centers_array[:, 0])
    
    if y_movement > x_movement * 1.5:
        print("Pattern: Strong vertical movement")
        print("Possible exercises: Squats, Lunges, Calf raises, Overhead press, Bicep curls")
    elif x_movement > y_movement * 1.5:
        print("Pattern: Strong horizontal movement")
        print("Possible exercises: Lateral raises, Chest fly, Side bends")
    else:
        print("Pattern: Mixed movement")
        print("Possible exercises: Push-ups, Pull-ups, Rows, Deadlifts")

# Check for repetitive motion
motion_changes = np.diff(motions)
sign_changes = np.sum(np.abs(np.diff(np.sign(motion_changes))) > 0)
if sign_changes > 3:
    print(f"Repetitive motion detected ({sign_changes} direction changes)")
    print("This suggests a repetitive exercise (likely isolation or compound movement)")
