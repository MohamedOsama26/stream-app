# Models Directory

Place your trained YOLOv8 weights file here:

```
backend/models/scientific_devices.pt
```

## How to get the model

### Option A — Train your own model
1. Collect and label images using [Roboflow](https://roboflow.com) or [LabelImg](https://github.com/HumanSignal/labelImg)
2. Export dataset in YOLOv8 format into `dataset/images/` and `dataset/labels/`
3. Run the training script:
   ```bash
   cd model-training
   python train.py
   ```
4. The trained weights are automatically copied here as `scientific_devices.pt`

### Option B — Use a pre-trained base model for testing
If you just want to test the server pipeline without a custom model, you can temporarily
rename any YOLOv8 `.pt` file (e.g., `yolov8n.pt`) to `scientific_devices.pt`.
It will detect COCO objects instead of scientific instruments, but the full
WebSocket/overlay/popup pipeline will be exercised.

## Notes
- The server starts fine even if this file is missing — it logs a warning and
  returns `{"detected": false}` for every frame until the model is placed here.
- After placing the file, restart the server with `uvicorn main:app --reload`.
