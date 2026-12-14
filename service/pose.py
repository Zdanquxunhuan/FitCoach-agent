"""Adapters return image-space coordinates and a visibility signal."""
from pathlib import Path

import cv2


class Pose:
    def __init__(self, model):
        self.mp = None
        self.box = None
        if model.endswith(".onnx"):
            from rtmlib import YOLOX, RTMPose
            detector = Path(model).with_name("yolox-tiny.onnx")
            if not detector.exists() or not Path(model).exists():
                raise FileNotFoundError("RTMPose and YOLOX weights required")
            self.det = YOLOX(str(detector), model_input_size=(416,416), backend="onnxruntime")
            self.net = RTMPose(model)
        else:
            import mediapipe as mp
            self.mp = mp
            vision = mp.tasks.vision
            self.net = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
                base_options=mp.tasks.BaseOptions(model_asset_path=model),
                running_mode=vision.RunningMode.VIDEO,
                min_pose_detection_confidence=0.4, min_pose_presence_confidence=0.4,
                min_tracking_confidence=0.4))

    def close(self):
        if self.mp:
            self.net.close()

    def frame(self, frame, index, ms):
        h, w = frame.shape[:2]
        if self.mp:
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            image = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=rgb)
            result = self.net.detect_for_video(image, ms)
            if not result.pose_landmarks:
                return None
            points = result.pose_landmarks[0]
            return [(p.x*w,p.y*h) for p in points], [p.visibility for p in points]

        if self.box is None or index % 5 == 0:
            boxes = self.det(frame)
            # Ignore small background detections. Require a single dominant
            # subject rather than silently picking between comparable people.
            areas = [(b[2]-b[0])*(b[3]-b[1]) for b in boxes]
            boxes = [b for b,a in zip(boxes,areas) if a >= max(0.03*w*h, 0.55*max(areas))]
            if len(boxes) != 1:
                self.box = None
                return None
            self.box = boxes[0][:4]
        coords, scores = self.net(frame,[self.box])
        # COCO-17 to the existing 33-slot drawing format. Unmeasured slots
        # duplicate a neighbouring point only for drawing, with zero visibility.
        mapping = [0,2,1,4,3,11,12,13,14,15,16,23,24,25,26,27,28]
        pts = [tuple(map(float,coords[0,0]))]*33
        vis = [0.0]*33
        for j,k in enumerate(mapping):
            pts[k] = tuple(map(float,coords[0,j]))
            vis[k] = min(1.0,float(scores[0,j]))
        for i in range(17,23):
            pts[i] = pts[15+i%2]
        for i in range(29,33):
            pts[i] = pts[27+(i-29)%2]
        return pts,vis
