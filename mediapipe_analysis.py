import cv2
import mediapipe as mp
import numpy as np
import os

video_path = r"F:\xwechat_files\wxid_ggtzfmfdw4kx21_f8c2\temp\RWTemp\2026-12\eeacee4d965f836fe1e98ddfe986648c\f5830966084f35d7d67e0414ffdddd0f.mp4"
output_dir = r"F:\myproject\FitCoach-agent\analysis"
os.makedirs(output_dir, exist_ok=True)

model_path = os.path.join(output_dir, "pose_landmarker_lite.task")

# Initialize MediaPipe PoseLandmarker
BaseOptions = mp.tasks.BaseOptions
PoseLandmarker = mp.tasks.vision.PoseLandmarker
PoseLandmarkerOptions = mp.tasks.vision.PoseLandmarkerOptions
VisionRunningMode = mp.tasks.vision.RunningMode

# Create a pose landmarker instance with IMAGE mode
options = PoseLandmarkerOptions(
    base_options=BaseOptions(model_asset_path=model_path),
    running_mode=VisionRunningMode.IMAGE,
    num_poses=1,
    min_pose_detection_confidence=0.5,
    min_pose_presence_confidence=0.5,
    min_tracking_confidence=0.5
)

pose_landmarker = PoseLandmarker.create_from_options(options)

cap = cv2.VideoCapture(video_path)
fps = cap.get(cv2.CAP_PROP_FPS)
total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

print(f"=== VIDEO INFO ===")
print(f"Resolution: {width}x{height} (portrait)")
print(f"FPS: {fps}")
print(f"Total frames: {total_frames}")
print(f"Duration: {total_frames/fps:.2f}s")
print()

# Collect landmark data for all frames
all_landmarks = []

frame_idx = 0
while True:
    ret, frame = cap.read()
    if not ret:
        break
    
    # Convert to RGB for MediaPipe
    rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
    
    # Detect pose landmarks
    result = pose_landmarker.detect(mp_image)
    
    if result.pose_landmarks:
        landmarks = []
        for lm in result.pose_landmarks[0]:  # First person
            landmarks.append({
                'x': lm.x,
                'y': lm.y,
                'z': lm.z
            })
        all_landmarks.append({
            'frame': frame_idx,
            'time': frame_idx / fps,
            'landmarks': landmarks
        })
    
    frame_idx += 1

cap.release()
pose_landmarker.close()

print(f"=== POSE DETECTION ===")
print(f"Successfully detected pose in {len(all_landmarks)} out of {total_frames} frames")
print()

# Analyze key body parts movement
if len(all_landmarks) > 0:
    # MediaPipe pose landmarks (33 points):
    # 0: nose
    # 11: left_shoulder, 12: right_shoulder
    # 13: left_elbow, 14: right_elbow
    # 15: left_wrist, 16: right_wrist
    # 23: left_hip, 24: right_hip
    # 25: left_knee, 26: right_knee
    # 27: left_ankle, 28: right_ankle
    
    key_points = {
        'nose': 0,
        'left_shoulder': 11,
        'right_shoulder': 12,
        'left_elbow': 13,
        'right_elbow': 14,
        'left_wrist': 15,
        'right_wrist': 16,
        'left_hip': 23,
        'right_hip': 24,
        'left_knee': 25,
        'right_knee': 26,
        'left_ankle': 27,
        'right_ankle': 28
    }
    
    print("=== BODY PART MOVEMENT ANALYSIS ===")
    
    movement_data = {}
    for name, idx in key_points.items():
        positions = [lm['landmarks'][idx] for lm in all_landmarks]
        x_coords = [p['x'] for p in positions]
        y_coords = [p['y'] for p in positions]
        
        x_range = max(x_coords) - min(x_coords)
        y_range = max(y_coords) - min(y_coords)
        total_range = np.sqrt(x_range**2 + y_range**2)
        
        movement_data[name] = {
            'x_range': x_range,
            'y_range': y_range,
            'total_range': total_range,
            'x_pixels': x_range * width,
            'y_pixels': y_range * height,
            'primary': 'VERTICAL' if y_range > x_range else 'HORIZONTAL'
        }
        
        print(f"\n{name}:")
        print(f"  Horizontal: {x_range:.3f} ({x_range*width:.0f}px)")
        print(f"  Vertical: {y_range:.3f} ({y_range*height:.0f}px)")
        print(f"  Total: {total_range:.3f}")
        print(f"  Direction: {movement_data[name]['primary']}")
    
    # Analyze specific exercise patterns
    print("\n" + "="*50)
    print("=== EXERCISE PATTERN ANALYSIS ===")
    print("="*50)
    
    # Key measurements
    shoulder_y = [lm['landmarks'][11]['y'] for lm in all_landmarks]
    shoulder_y_range = max(shoulder_y) - min(shoulder_y)
    
    hip_y = [lm['landmarks'][23]['y'] for lm in all_landmarks]
    hip_y_range = max(hip_y) - min(hip_y)
    
    knee_y = [lm['landmarks'][25]['y'] for lm in all_landmarks]
    knee_y_range = max(knee_y) - min(knee_y)
    
    elbow_y = [lm['landmarks'][13]['y'] for lm in all_landmarks]
    elbow_y_range = max(elbow_y) - min(elbow_y)
    
    wrist_y = [lm['landmarks'][15]['y'] for lm in all_landmarks]
    wrist_y_range = max(wrist_y) - min(wrist_y)
    
    ankle_y = [lm['landmarks'][27]['y'] for lm in all_landmarks]
    ankle_y_range = max(ankle_y) - min(ankle_y)
    
    print(f"\nKey Body Part Vertical Ranges:")
    print(f"  Shoulder: {shoulder_y_range:.3f} ({shoulder_y_range*height:.0f}px)")
    print(f"  Hip: {hip_y_range:.3f} ({hip_y_range*height:.0f}px)")
    print(f"  Knee: {knee_y_range:.3f} ({knee_y_range*height:.0f}px)")
    print(f"  Elbow: {elbow_y_range:.3f} ({elbow_y_range*height:.0f}px)")
    print(f"  Wrist: {wrist_y_range:.3f} ({wrist_y_range*height:.0f}px)")
    print(f"  Ankle: {ankle_y_range:.3f} ({ankle_y_range*height:.0f}px)")
    
    # Calculate body center movement
    body_centers = []
    for lm in all_landmarks:
        center_y = (lm['landmarks'][11]['y'] + lm['landmarks'][12]['y'] + 
                    lm['landmarks'][23]['y'] + lm['landmarks'][24]['y']) / 4
        body_centers.append(center_y)
    body_center_range = max(body_centers) - min(body_centers)
    
    print(f"\nBody center vertical range: {body_center_range:.3f}")
    
    # Analyze joint angles
    print("\n" + "="*50)
    print("=== JOINT ANGLE ANALYSIS ===")
    print("="*50)
    
    def calculate_angle(a, b, c):
        """Calculate angle at point b given three points a, b, c"""
        a = np.array([a['x'], a['y']])
        b = np.array([b['x'], b['y']])
        c = np.array([c['x'], c['y']])
        
        ba = a - b
        bc = c - b
        
        cosine_angle = np.dot(ba, bc) / (np.linalg.norm(ba) * np.linalg.norm(bc) + 1e-6)
        angle = np.arccos(np.clip(cosine_angle, -1.0, 1.0))
        
        return np.degrees(angle)
    
    # Calculate elbow angles over time
    elbow_angles = []
    for lm in all_landmarks:
        angle = calculate_angle(
            lm['landmarks'][11],  # shoulder
            lm['landmarks'][13],  # elbow
            lm['landmarks'][15]   # wrist
        )
        elbow_angles.append(angle)
    
    print(f"\nElbow angle:")
    print(f"  Range: {min(elbow_angles):.1f}° - {max(elbow_angles):.1f}°")
    print(f"  Change: {max(elbow_angles) - min(elbow_angles):.1f}°")
    print(f"  Average: {np.mean(elbow_angles):.1f}°")
    
    # Calculate knee angles over time
    knee_angles = []
    for lm in all_landmarks:
        angle = calculate_angle(
            lm['landmarks'][23],  # hip
            lm['landmarks'][25],  # knee
            lm['landmarks'][27]   # ankle
        )
        knee_angles.append(angle)
    
    print(f"\nKnee angle:")
    print(f"  Range: {min(knee_angles):.1f}° - {max(knee_angles):.1f}°")
    print(f"  Change: {max(knee_angles) - min(knee_angles):.1f}°")
    print(f"  Average: {np.mean(knee_angles):.1f}°")
    
    # Calculate hip angles over time
    hip_angles = []
    for lm in all_landmarks:
        angle = calculate_angle(
            lm['landmarks'][11],  # shoulder
            lm['landmarks'][23],  # hip
            lm['landmarks'][25]   # knee
        )
        hip_angles.append(angle)
    
    print(f"\nHip angle:")
    print(f"  Range: {min(hip_angles):.1f}° - {max(hip_angles):.1f}°")
    print(f"  Change: {max(hip_angles) - min(hip_angles):.1f}°")
    print(f"  Average: {np.mean(hip_angles):.1f}°")
    
    # Calculate shoulder angles (arm position relative to torso)
    shoulder_angles = []
    for lm in all_landmarks:
        angle = calculate_angle(
            lm['landmarks'][13],  # elbow
            lm['landmarks'][11],  # shoulder
            lm['landmarks'][23]   # hip
        )
        shoulder_angles.append(angle)
    
    print(f"\nShoulder angle (arm position):")
    print(f"  Range: {min(shoulder_angles):.1f}° - {max(shoulder_angles):.1f}°")
    print(f"  Change: {max(shoulder_angles) - min(shoulder_angles):.1f}°")
    print(f"  Average: {np.mean(shoulder_angles):.1f}°")
    
    # EXERCISE IDENTIFICATION
    print("\n" + "="*50)
    print("=== EXERCISE IDENTIFICATION ===")
    print("="*50)
    
    # Determine exercise type based on movement patterns
    exercise_hints = []
    
    # Check if body moves up and down
    if body_center_range > 0.08:
        exercise_hints.append("SIGNIFICANT VERTICAL BODY MOVEMENT")
        if hip_y_range > 0.08 and knee_y_range > 0.05:
            exercise_hints.append("Hip and knee both move -> SQUAT pattern")
        if knee_y_range > 0.1:
            exercise_hints.append("Large knee movement -> LEG EXERCISE")
    else:
        exercise_hints.append("MINIMAL VERTICAL BODY MOVEMENT")
    
    # Check arm vs leg dominance
    arm_movement = movement_data['left_elbow']['total_range'] + movement_data['right_elbow']['total_range']
    leg_movement = movement_data['left_knee']['total_range'] + movement_data['right_knee']['total_range']
    
    print(f"\nArm movement magnitude: {arm_movement:.3f}")
    print(f"Leg movement magnitude: {leg_movement:.3f}")
    
    if arm_movement > leg_movement * 1.5:
        exercise_hints.append("ARM-DOMINANT exercise")
        if elbow_y_range > 0.08:
            exercise_hints.append("Significant elbow movement -> ARM CURL or EXTENSION")
        if shoulder_angles and (max(shoulder_angles) - min(shoulder_angles)) > 30:
            exercise_hints.append("Large shoulder angle change -> RAISE or PRESS movement")
    elif leg_movement > arm_movement * 1.5:
        exercise_hints.append("LEG-DOMINANT exercise")
    else:
        exercise_hints.append("COMPOUND exercise (arms and legs)")
    
    # Check elbow angle changes
    elbow_angle_change = max(elbow_angles) - min(elbow_angles)
    if elbow_angle_change > 40:
        exercise_hints.append(f"Large elbow angle change ({elbow_angle_change:.0f}°) -> PUSH or PULL movement")
    
    # Check knee angle changes
    knee_angle_change = max(knee_angles) - min(knee_angles)
    if knee_angle_change > 30:
        exercise_hints.append(f"Large knee angle change ({knee_angle_change:.0f}°) -> SQUAT or LUNGE pattern")
    
    # Check if ankles are stable (standing exercise)
    if ankle_y_range < 0.03:
        exercise_hints.append("Ankles stable -> STANDING exercise")
    
    print("\nExercise characteristics:")
    for hint in exercise_hints:
        print(f"  - {hint}")
    
    # Make final determination
    print("\n" + "="*50)
    print("=== LIKELY EXERCISE ===")
    print("="*50)
    
    # Score different exercises
    scores = {
        'Bicep Curl': 0,
        'Squat': 0,
        'Overhead Press': 0,
        'Lateral Raise': 0,
        'Push-up': 0,
        'Deadlift': 0,
        'Lunge': 0,
        'Tricep Extension': 0
    }
    
    # Bicep curl: elbow angle changes, minimal body movement, arm dominant
    if elbow_angle_change > 40 and body_center_range < 0.08 and arm_movement > leg_movement:
        scores['Bicep Curl'] += 3
    if elbow_y_range > 0.08 and shoulder_y_range < 0.05:
        scores['Bicep Curl'] += 2
    
    # Squat: large knee and hip movement, body moves up/down
    if knee_angle_change > 30 and hip_y_range > 0.08:
        scores['Squat'] += 3
    if body_center_range > 0.08 and leg_movement > arm_movement:
        scores['Squat'] += 2
    
    # Overhead press: arms go up, minimal leg movement
    if wrist_y_range > 0.15 and ankle_y_range < 0.03:
        scores['Overhead Press'] += 2
    if shoulder_angles and min(shoulder_angles) < 90:
        scores['Overhead Press'] += 1
    
    # Lateral raise: arms move sideways, minimal vertical movement
    if movement_data['left_wrist']['x_range'] > 0.1 and movement_data['left_wrist']['y_range'] < 0.05:
        scores['Lateral Raise'] += 3
    
    # Tricep extension: elbow angle changes significantly
    if elbow_angle_change > 50:
        scores['Tricep Extension'] += 2
    
    # Lunge: one leg moves more than other, knee angle changes
    if knee_angle_change > 30 and body_center_range > 0.05:
        scores['Lunge'] += 1
    
    # Print scores
    print("\nExercise probability scores:")
    sorted_scores = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    for exercise, score in sorted_scores:
        if score > 0:
            print(f"  {exercise}: {score}")
    
    if sorted_scores[0][1] > 0:
        print(f"\nMost likely exercise: {sorted_scores[0][0].upper()}")
    else:
        print("\nUnable to determine specific exercise with high confidence")
        print("Movement characteristics suggest a resistance training exercise")
    
    # Save detailed data
    with open(os.path.join(output_dir, 'pose_analysis.txt'), 'w', encoding='utf-8') as f:
        f.write("="*60 + "\n")
        f.write("FITNESS VIDEO POSE ANALYSIS\n")
        f.write("="*60 + "\n\n")
        f.write(f"Video: {video_path}\n")
        f.write(f"Resolution: {width}x{height}\n")
        f.write(f"Duration: {total_frames/fps:.2f}s\n")
        f.write(f"Frames analyzed: {len(all_landmarks)}\n\n")
        
        f.write("Frame-by-frame data:\n")
        f.write("Frame,Time,ElbowAngle,KneeAngle,HipAngle,ShoulderAngle,ShoulderY,HipY,KneeY,ElbowY,WristY\n")
        for i, lm in enumerate(all_landmarks):
            f.write(f"{lm['frame']},{lm['time']:.3f},{elbow_angles[i]:.1f},{knee_angles[i]:.1f},{hip_angles[i]:.1f},{shoulder_angles[i]:.1f},"
                   f"{lm['landmarks'][11]['y']:.3f},{lm['landmarks'][23]['y']:.3f},"
                   f"{lm['landmarks'][25]['y']:.3f},{lm['landmarks'][13]['y']:.3f},{lm['landmarks'][15]['y']:.3f}\n")
    
    print(f"\n\nDetailed data saved to: {output_dir}/pose_analysis.txt")
    
    # Create visualization with skeleton overlay
    print("\nGenerating visualization frames...")
    cap = cv2.VideoCapture(video_path)
    viz_dir = os.path.join(output_dir, 'visualization')
    os.makedirs(viz_dir, exist_ok=True)
    
    # Reinitialize for video mode
    pose_landmarker.close()
    options = PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=model_path),
        running_mode=VisionRunningMode.IMAGE,
        num_poses=1,
        min_pose_detection_confidence=0.5,
        min_pose_presence_confidence=0.5,
        min_tracking_confidence=0.5
    )
    pose_landmarker = PoseLandmarker.create_from_options(options)
    
    frame_idx = 0
    viz_count = 0
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        
        # Process every 15th frame for visualization
        if frame_idx % 15 == 0:
            rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
            
            result = pose_landmarker.detect(mp_image)
            
            if result.pose_landmarks:
                # Draw pose landmarks
                for landmarks in result.pose_landmarks:
                    for lm in landmarks:
                        x = int(lm.x * width)
                        y = int(lm.y * height)
                        cv2.circle(frame, (x, y), 5, (0, 255, 0), -1)
                    
                    # Draw connections
                    connections = [
                        (11, 12), (11, 13), (13, 15), (12, 14), (14, 16),
                        (11, 23), (12, 24), (23, 24), (23, 25), (25, 27),
                        (24, 26), (26, 28)
                    ]
                    for start, end in connections:
                        start_lm = landmarks[start]
                        end_lm = landmarks[end]
                        start_point = (int(start_lm.x * width), int(start_lm.y * height))
                        end_point = (int(end_lm.x * width), int(end_lm.y * height))
                        cv2.line(frame, start_point, end_point, (255, 0, 0), 2)
                
                # Add timestamp
                time_str = f"{frame_idx/fps:.2f}s"
                cv2.putText(frame, time_str, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 255), 2)
                
                # Save frame
                out_path = os.path.join(viz_dir, f"viz_{frame_idx:04d}.png")
                cv2.imwrite(out_path, frame)
                viz_count += 1
        
        frame_idx += 1
    
    cap.release()
    pose_landmarker.close()
    print(f"Generated {viz_count} visualization frames in: {viz_dir}")

print("\n" + "="*60)
print("=== ANALYSIS COMPLETE ===")
print("="*60)
