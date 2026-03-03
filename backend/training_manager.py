"""
training_manager.py — Manages YOLOv8 retraining in a background thread.

Express passes all image file paths + annotations in the /training/start request,
so this module never needs to know where uploads live.
"""

import json
import logging
import queue
import shutil
import threading
import os
import tempfile
import sys
from pathlib import Path

# ensure I/O uses UTF-8 to avoid Windows charmap decoding errors
os.environ.setdefault("PYTHONIOENCODING", "utf-8")
os.environ.setdefault("PYTHONUTF8", "1")
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except AttributeError:
    # older Python versions may not have reconfigure; ignore
    pass

logger = logging.getLogger(__name__)

# use a location outside the workspace (e.g. system temp) to avoid OneDrive locking
# compute TMP_DATASET on demand so changes take effect without restarting the process
def get_tmp_dataset() -> Path:
    base = os.environ.get("STREAMAPP_TMP_DATASET") or tempfile.gettempdir()
    return Path(base) / "stream-app-tmp-dataset"

BACKEND_DIR  = Path(__file__).parent
MODELS_DIR   = BACKEND_DIR / "models"


class TrainingManager:
    def __init__(self):
        self.status            = "idle"
        self.progress_log: list[str] = []
        self._log_queue: queue.Queue = queue.Queue()
        self._thread: threading.Thread | None = None
        self._detector         = None
        self.best_map: float | None = None
        self.current_epoch: int = 0
        self.total_epochs:  int = 0

    def set_detector(self, detector):
        self._detector = detector

    def is_running(self) -> bool:
        # Auto-heal: if the thread exited without updating status, mark as failed
        if self.status == "running" and self._thread is not None and not self._thread.is_alive():
            self.status = "failed"
            self._log("Training thread terminated unexpectedly.")
        return self.status == "running"

    def reset(self):
        """Force-reset status to idle (use when stuck after a crash/restart)."""
        if self._thread and self._thread.is_alive():
            return False  # don't reset while genuinely running
        self.status = "idle"
        self.progress_log = []
        self.best_map = None
        self.current_epoch = 0
        self.total_epochs  = 0
        return True

    def start_training(
        self,
        epochs: int = 50,
        batch: int = 16,
        class_names: list[str] = None,
        images: list[dict] = None,   # [{filepath, width, height, annotations:[{label,x,y,width,height}]}]
    ):
        if self.is_running():
            return False, "Training already in progress"

        if not images:
            return False, "No annotated images provided"

        self.status = "running"
        self.progress_log = []
        self.best_map = None
        self.current_epoch = 0
        self.total_epochs  = 0

        self._thread = threading.Thread(
            target=self._run,
            args=(epochs, batch, class_names or [], images),
            daemon=True,
        )
        self._thread.start()
        return True, "Training started"

    def _emit(self, item):
        """Put a string or dict into the queue. Strings also go to progress_log."""
        if isinstance(item, str):
            self.progress_log.append(item)
            logger.info(f"[training] {item}")
        self._log_queue.put(item)

    def _log(self, line: str):
        """Convenience: emit a plain log string."""
        self._emit(line)

    def iter_new_lines(self):
        while self.is_running() or not self._log_queue.empty():
            try:
                yield self._log_queue.get(timeout=1.0)
            except queue.Empty:
                if not self.is_running():
                    break

    def _run(self, epochs: int, batch: int, class_names: list[str], images: list[dict]):
        try:
            self._prepare_dataset(class_names, images)
            self._train(epochs, batch)
            self._copy_model()
            if self._detector:
                self._log("Reloading detection model...")
                self._detector.reload()
            self._emit({"type": "phase", "phase": "done"})
            self.status = "completed"
            self._log("Training completed successfully.")
        except Exception as e:
            self.status = "failed"
            self._log(f"Training failed: {e}")
            # also push full traceback into progress log for easier client debugging
            import traceback
            tb = traceback.format_exc()
            self._log(tb)
            logger.error(f"Training error: {e}", exc_info=True)

    def _prepare_dataset(self, class_names: list[str], images: list[dict]):
        self._emit({"type": "phase", "phase": "dataset"})
        self._log(f"Preparing dataset: {len(images)} annotated images, {len(class_names)} classes")

        # attempt to remove old workspace dataset if present (don't fail on errors)
        legacy = BACKEND_DIR / "data" / "tmp_dataset"
        if legacy.exists():
            try:
                shutil.rmtree(legacy)
            except Exception as e:
                self._log(f"WARNING: could not delete legacy TMP dataset {legacy}: {e}")

        tmp = get_tmp_dataset()
        self._log(f"using TMP_DATASET = {tmp}")
        # Prepare temp dataset folder (labels and file lists only)
        if tmp.exists():
            shutil.rmtree(tmp)
        # we don't copy images – training will reference them directly from their upload paths
        (tmp / "labels").mkdir(parents=True, exist_ok=True)

        # 80/20 split
        split_idx = max(1, int(len(images) * 0.8))
        splits = {
            "train": images[:split_idx],
            "val":   images[split_idx:] if len(images) > 1 else images[:1],
        }

        train_paths: list[str] = []
        val_paths:   list[str] = []

        for split, items in splits.items():
            for item in items:
                src = Path(item["filepath"])
                if not src.exists():
                    self._log(f"WARNING: image not found, skipping: {src}")
                    continue

                # record path based on split
                if split == "train":
                    train_paths.append(str(src.resolve()))
                else:
                    val_paths.append(str(src.resolve()))

                # Determine image size
                img_w = item.get("width") or 0
                img_h = item.get("height") or 0
                if img_w == 0 or img_h == 0:
                    try:
                        from PIL import Image as PILImage
                        with PILImage.open(src) as pil:
                            img_w, img_h = pil.size
                    except Exception:
                        img_w, img_h = 640, 480

                # create corresponding YOLO label file (same folder as original image)
                txt_path = src.with_suffix("")
                txt_path = src.parent / (src.stem + ".txt")
                lines = []
                for ann in item.get("annotations", []):
                    lbl = ann.get("label", "")
                    if lbl not in class_names:
                        continue
                    cls_id = class_names.index(lbl)
                    x, y, w, h = ann["x"], ann["y"], ann["width"], ann["height"]
                    cx = (x + w / 2) / img_w
                    cy = (y + h / 2) / img_h
                    nw = w / img_w
                    nh = h / img_h
                    lines.append(f"{cls_id} {cx:.6f} {cy:.6f} {nw:.6f} {nh:.6f}")
                # write label file in utf-8 to avoid cp1252 issues
                txt_path.write_text("\n".join(lines), encoding="utf-8")

        tmp = get_tmp_dataset()
        # write train/val file lists inside temp directory
        (tmp / "train.txt").write_text("\n".join(train_paths), encoding="utf-8")
        (tmp / "val.txt").write_text("\n".join(val_paths), encoding="utf-8")

        # Write dataset.yaml pointing at our generated file lists
        yaml_path = tmp / "dataset.yaml"
        yaml_path.write_text(
            f"path: {tmp.as_posix()}\n"
            f"train: { (tmp / 'train.txt').as_posix() }\n"
            f"val: { (tmp / 'val.txt').as_posix() }\n"
            f"nc: {len(class_names)}\n"
            f"names: {json.dumps(class_names)}\n"
        , encoding="utf-8")
        self._log("Dataset ready.")

    def _train(self, epochs: int, batch: int):
        from ultralytics import YOLO

        tmp = get_tmp_dataset()
        yaml_path = tmp / "dataset.yaml"
        runs_dir  = BACKEND_DIR / "data" / "training_runs"
        runs_dir.mkdir(parents=True, exist_ok=True)
        # remove previous 'run' folder so YOLO doesn't reuse old dataset.yaml
        old = runs_dir / "run"
        if old.exists():
            try:
                shutil.rmtree(old)
            except Exception as e:
                logger.warning(f"Could not clear previous run directory: {e}")

        self.total_epochs  = epochs
        self.current_epoch = 0

        self._emit({"type": "phase", "phase": "training"})
        self._log(f"Starting YOLOv8: epochs={epochs}, batch={batch}")

        # always load model from local copy to avoid remote download issues
        local_model = BACKEND_DIR / "yolov8n.pt"
        if not local_model.exists():
            self._log(f"WARNING: local model {local_model} not found, YOLO may download from internet")
            model = YOLO("yolov8n.pt")
        else:
            model = YOLO(str(local_model))

        def on_fit_epoch_end(trainer):
            e       = trainer.epoch + 1
            metrics = trainer.metrics or {}

            map50          = float(metrics.get("metrics/mAP50(B)",     0.0))
            map50_95       = float(metrics.get("metrics/mAP50-95(B)", 0.0))
            precision      = float(metrics.get("metrics/precision(B)", 0.0))
            recall         = float(metrics.get("metrics/recall(B)",    0.0))
            box_loss       = float(metrics.get("val/box_loss",         0.0))
            cls_loss       = float(metrics.get("val/cls_loss",         0.0))
            dfl_loss       = float(metrics.get("val/dfl_loss",         0.0))
            train_box_loss = float(metrics.get("train/box_loss",       0.0))
            train_cls_loss = float(metrics.get("train/cls_loss",       0.0))
            train_dfl_loss = float(metrics.get("train/dfl_loss",       0.0))
            lr             = float(trainer.optimizer.param_groups[0].get("lr", 0.0))

            self.current_epoch = e
            if map50 > (self.best_map or 0.0):
                self.best_map = map50

            self._emit({
                "type":           "epoch",
                "epoch":          e,
                "total":          trainer.epochs,
                "map50":          round(map50,          4),
                "map50_95":       round(map50_95,       4),
                "precision":      round(precision,      4),
                "recall":         round(recall,         4),
                "box_loss":       round(box_loss,       4),
                "cls_loss":       round(cls_loss,       4),
                "dfl_loss":       round(dfl_loss,       4),
                "train_box_loss": round(train_box_loss, 4),
                "train_cls_loss": round(train_cls_loss, 4),
                "train_dfl_loss": round(train_dfl_loss, 4),
                "lr":             round(lr,             6),
            })

        model.add_callback("on_fit_epoch_end", on_fit_epoch_end)

        try:
            results = model.train(
                data=str(yaml_path),
                epochs=epochs,
                imgsz=640,
                batch=batch,
                project=str(runs_dir),
                name="run",
                exist_ok=True,
                verbose=False,
            )
        except UnicodeDecodeError as ude:
            # this is the charmap error we saw before
            self._log(f"Training failed due to encoding issue: {ude}")
            raise

        # Fallback: ensure best_map is set from final results
        if results and hasattr(results, "results_dict"):
            fm = results.results_dict.get("metrics/mAP50(B)", 0)
            if fm and (self.best_map is None or float(fm) > self.best_map):
                self.best_map = float(fm)

    def _copy_model(self):
        self._emit({"type": "phase", "phase": "saving"})
        best = BACKEND_DIR / "data" / "training_runs" / "run" / "weights" / "best.pt"
        if not best.exists():
            raise FileNotFoundError(f"best.pt not found at {best}")
        MODELS_DIR.mkdir(exist_ok=True)
        dest = MODELS_DIR / "scientific_devices.pt"
        shutil.copy2(best, dest)
        self._log(f"Model saved to {dest}")


training_manager = TrainingManager()
