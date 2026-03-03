import io
import logging
import os
from pathlib import Path

import numpy as np
from PIL import Image

logger = logging.getLogger(__name__)

MODEL_PATH = Path(__file__).parent / "models" / "scientific_devices.pt"
# detection configuration (can be overridden via environment vars)
CONFIDENCE_THRESHOLD = float(os.environ.get("DETECT_CONF", "0.3"))
INPUT_WIDTH = int(os.environ.get("DETECT_WIDTH", "640"))
INPUT_HEIGHT = int(os.environ.get("DETECT_HEIGHT", "480"))


class Detector:
    def __init__(self):
        self.model = None
        self.is_busy = False
        self._class_names: list[str] = []
        self._load_model()

    def _load_model(self):
        if not MODEL_PATH.exists():
            logger.warning(
                f"Model file not found at {MODEL_PATH}. "
                "Server will run but all detections will return 'detected: false'. "
                "Place scientific_devices.pt in backend/models/ and restart."
            )
            return

        try:
            from ultralytics import YOLO
            self.model = YOLO(str(MODEL_PATH))
            # Warm up the model with a dummy frame
            dummy = np.zeros((INPUT_HEIGHT, INPUT_WIDTH, 3), dtype=np.uint8)
            self.model(dummy, verbose=False)
            logger.info(f"Model loaded successfully from {MODEL_PATH}")
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            self.model = None

    def detect(self, image_bytes: bytes) -> dict | None:
        """
        Run inference on JPEG image bytes.
        Returns a dict with label, confidence, bbox (x, y, width, height)
        relative to INPUT_WIDTH x INPUT_HEIGHT, or None if nothing detected.
        """
        if self.model is None:
            return None

        self.is_busy = True
        try:
            image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
            img_array = np.array(image)

            # run inference; do not force a particular size — model will maintain aspect
            results = self.model(
                img_array,
                conf=CONFIDENCE_THRESHOLD,
                verbose=False,
                # imgsz can be omitted or provided as a single int for square
                # use default to let YOLO choose optimal resize
            )

            if not results or len(results[0].boxes) == 0:
                return None

            # Take the highest-confidence detection
            boxes = results[0].boxes
            best_idx = int(boxes.conf.argmax())

            conf = float(boxes.conf[best_idx])
            cls_id = int(boxes.cls[best_idx])
            label = results[0].names[cls_id]

            # xyxy coordinates are given in original image pixels; scale them to
            # our expected FRAME dimensions so the front-end can draw them correctly.
            orig_h, orig_w = img_array.shape[:2]
            x1_o, y1_o, x2_o, y2_o = boxes.xyxy[best_idx].tolist()
            # compute scaling factors
            sx = INPUT_WIDTH  / orig_w
            sy = INPUT_HEIGHT / orig_h
            x1 = x1_o * sx
            y1 = y1_o * sy
            x2 = x2_o * sx
            y2 = y2_o * sy

            return {
                "label": label,
                "confidence": conf,
                "bbox": {
                    "x": round(x1),
                    "y": round(y1),
                    "width": round(x2 - x1),
                    "height": round(y2 - y1),
                },
            }

        except Exception as e:
            logger.error(f"Detection error: {e}")
            return None
        finally:
            self.is_busy = False

    def reload(self):
        """Hot-reload the model after retraining — no server restart needed."""
        logger.info("Reloading model...")
        self.is_busy = True
        self.model = None
        try:
            self._load_model()
        finally:
            self.is_busy = False
