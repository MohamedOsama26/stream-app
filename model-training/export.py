"""
export.py — Export the trained model to additional formats (ONNX, TFLite, etc.)

Usage:
    python export.py [--format onnx]

Supported formats: onnx, torchscript, tflite, coreml, openvino
The exported file is placed in the same directory as the source .pt file.
"""

import argparse
from pathlib import Path

from ultralytics import YOLO

MODEL_PATH = Path(__file__).parent.parent / "backend" / "models" / "scientific_devices.pt"


def export(fmt: str, imgsz: int):
    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"Model not found at {MODEL_PATH}\n"
            "Run train.py first to produce the weights file."
        )

    print(f"[export] Loading model from {MODEL_PATH}")
    model = YOLO(str(MODEL_PATH))

    print(f"[export] Exporting to format: {fmt} (imgsz={imgsz})")
    output = model.export(format=fmt, imgsz=imgsz)
    print(f"[export] Exported to: {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Export trained model to a deployment format")
    parser.add_argument("--format", default="onnx",
                        help="Export format: onnx, torchscript, tflite, coreml, openvino (default: onnx)")
    parser.add_argument("--imgsz",  type=int, default=640,
                        help="Input image size (default: 640)")
    args = parser.parse_args()

    export(fmt=args.format, imgsz=args.imgsz)
