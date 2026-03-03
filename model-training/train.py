"""
train.py — Train a YOLOv8 model on the scientific device dataset.

Usage:
    python train.py [--epochs N] [--batch N] [--model yolov8n.pt]

After training, the best weights file is automatically copied to
backend/models/scientific_devices.pt so the server can use them immediately.

Requirements: ultralytics (pip install ultralytics)
Recommended: run on a GPU machine or Google Colab for reasonable speed.
"""

import argparse
import shutil
from pathlib import Path

from ultralytics import YOLO

# ── Paths ──────────────────────────────────────────────────────────────────
SCRIPT_DIR   = Path(__file__).parent
DATASET_YAML = SCRIPT_DIR / "dataset.yaml"
OUTPUT_DIR   = SCRIPT_DIR / "runs"
BACKEND_MODELS = SCRIPT_DIR.parent / "backend" / "models"
DEST_MODEL   = BACKEND_MODELS / "scientific_devices.pt"


def train(base_model: str, epochs: int, batch: int, imgsz: int):
    print(f"[train] Base model : {base_model}")
    print(f"[train] Epochs     : {epochs}")
    print(f"[train] Batch size : {batch}")
    print(f"[train] Image size : {imgsz}")
    print(f"[train] Dataset    : {DATASET_YAML}")
    print()

    if not DATASET_YAML.exists():
        raise FileNotFoundError(f"dataset.yaml not found at {DATASET_YAML}")

    model = YOLO(base_model)

    results = model.train(
        data=str(DATASET_YAML),
        epochs=epochs,
        imgsz=imgsz,
        batch=batch,
        project=str(OUTPUT_DIR),
        name="sci-detector",
        exist_ok=True,
        verbose=True,
    )

    # Locate the best weights produced by this training run
    best_pt = Path(results.save_dir) / "weights" / "best.pt"
    if not best_pt.exists():
        print(f"[train] WARNING: best.pt not found at {best_pt}")
        return

    # Copy to backend/models/
    BACKEND_MODELS.mkdir(parents=True, exist_ok=True)
    shutil.copy2(best_pt, DEST_MODEL)
    print(f"\n[train] Done! Model saved to {DEST_MODEL}")
    print("[train] Restart the backend server to load the new model.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Train YOLOv8 on scientific devices")
    parser.add_argument("--model",  default="yolov8n.pt",
                        help="Base YOLOv8 model to fine-tune (default: yolov8n.pt)")
    parser.add_argument("--epochs", type=int, default=100,
                        help="Number of training epochs (default: 100)")
    parser.add_argument("--batch",  type=int, default=16,
                        help="Batch size (default: 16, use 8 if OOM)")
    parser.add_argument("--imgsz",  type=int, default=640,
                        help="Input image size (default: 640)")
    args = parser.parse_args()

    train(
        base_model=args.model,
        epochs=args.epochs,
        batch=args.batch,
        imgsz=args.imgsz,
    )
