import asyncio
import json
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from detector import Detector
from device_database import DeviceDatabase
from training_manager import training_manager

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

detector = Detector()
db = DeviceDatabase()
training_manager.set_detector(detector)


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Scientific Device Detector server starting...")
    yield
    logger.info("Server shutting down.")


app = FastAPI(title="Scientific Device Detector", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve training result images (confusion matrix, PR curve, etc.)
_RUNS_DIR = Path(__file__).parent / "data" / "training_runs"
_RUNS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/training-results", StaticFiles(directory=str(_RUNS_DIR)), name="training-results")


# ── Status / Health ────────────────────────────────────────────────────────

@app.get("/")
async def root():
    training_manager.is_running()   # auto-heal stale status
    return {
        "service": "Scientific Device Detector — AI Backend",
        "model": {
            "loaded": detector.model is not None,
            "busy":   detector.is_busy,
        },
        "training": {
            "status":    training_manager.status,
            "best_map":  training_manager.best_map,
            "log_lines": len(training_manager.progress_log),
        },
        "endpoints": {
            "websocket":        "ws://<host>:8000/detect",
            "training_start":   "POST /training/start",
            "training_status":  "GET  /training/status",
            "training_reset":   "POST /training/reset",
            "training_progress":"GET  /training/progress  (SSE)",
        },
    }

@app.get("/health")
async def health():
    return {
        "status": "ok",
        "model_loaded": detector.model is not None,
        "training_status": training_manager.status,
    }


# ── Detection WebSocket ────────────────────────────────────────────────────

@app.websocket("/detect")
async def detect_endpoint(websocket: WebSocket):
    await websocket.accept()
    logger.info(f"Client connected: {websocket.client}")

    try:
        while True:
            frame_bytes = await websocket.receive_bytes()

            if detector.is_busy:
                await websocket.send_text(json.dumps({"detected": False}))
                continue

            loop = asyncio.get_event_loop()

            def _detect_with_info(fb):
                r = detector.detect(fb)
                if r:
                    r["info"] = db.get_info(r["label"])
                return r

            result = await loop.run_in_executor(None, _detect_with_info, frame_bytes)

            if result is None:
                await websocket.send_text(json.dumps({"detected": False}))
            else:
                response = {
                    "detected": True,
                    "label": result["label"],
                    "confidence": round(result["confidence"], 3),
                    "bbox": result["bbox"],
                    "info": result["info"],
                }
                await websocket.send_text(json.dumps(response))

    except WebSocketDisconnect:
        logger.info(f"Client disconnected: {websocket.client}")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        try:
            await websocket.close()
        except Exception:
            pass


# ── Training endpoints (called by Express server) ─────────────────────────

class TrainingRequest(BaseModel):
    epochs: int = 50
    batch: int = 16
    class_names: list[str] = []
    images: list[dict] = []   # [{filepath, width, height, annotations:[...]}]


@app.post("/training/start")
async def training_start(req: TrainingRequest):
    if training_manager.is_running():
        raise HTTPException(status_code=409, detail="Training already in progress")
    ok, msg = training_manager.start_training(
        epochs=req.epochs,
        batch=req.batch,
        class_names=req.class_names,
        images=req.images,
    )
    if not ok:
        raise HTTPException(status_code=409, detail=msg)
    return {"message": msg}


@app.get("/training/status")
async def training_status():
    training_manager.is_running()   # trigger auto-heal check
    return {
        "status":        training_manager.status,
        "best_map":      training_manager.best_map,
        "log_lines":     len(training_manager.progress_log),
        "current_epoch": training_manager.current_epoch,
        "total_epochs":  training_manager.total_epochs,
    }


@app.post("/training/reset")
async def training_reset():
    """Reset a stuck 'running' status back to idle."""
    ok = training_manager.reset()
    if not ok:
        raise HTTPException(status_code=409, detail="Training is still running")
    return {"status": "idle"}


@app.get("/training/progress")
async def training_progress():
    """SSE stream of training log lines."""

    def event_stream():
        for item in training_manager.iter_new_lines():
            if isinstance(item, str):
                payload = {"type": "log", "line": item}
            else:
                payload = item
            yield f"data: {json.dumps(payload)}\n\n"
        yield f"data: {json.dumps({'done': True, 'status': training_manager.status})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/training/result-images")
async def training_result_images():
    """List post-training result images that exist in the latest run directory."""
    run_dir = Path(__file__).parent / "data" / "training_runs" / "run"
    candidates = [
        "results.png",
        "confusion_matrix_normalized.png",
        "PR_curve.png",
        "F1_curve.png",
        "labels.jpg",
    ]
    return {"images": [f for f in candidates if (run_dir / f).exists()]}
