"""
convert_coco_to_yolo.py — Convert COCO labels.json to YOLO .txt format.

Reads:
  dataset/images/train/labels.json  →  dataset/images/train/labels/*.txt
  dataset/images/val/labels.json    →  dataset/images/val/labels/*.txt

Each .txt file contains one line per annotation:
  <class_id> <cx> <cy> <w> <h>   (all values normalised 0-1)

Run once before training:
  python convert_coco_to_yolo.py
"""

import json
from pathlib import Path

DATASET_ROOT = Path(__file__).parent.parent / "dataset" / "images"
SPLITS = ["train", "val"]


def convert_split(split: str):
    json_path = DATASET_ROOT / split / "labels.json"
    labels_out = DATASET_ROOT / split / "labels"
    labels_out.mkdir(exist_ok=True)

    with open(json_path, encoding="utf-8") as f:
        data = json.load(f)

    # Build category id → 0-based class index (skip background id=0)
    # Sort by id so the mapping is deterministic
    categories = sorted(
        [c for c in data["categories"] if c["name"] != "background"],
        key=lambda c: c["id"],
    )
    id_to_class = {c["id"]: idx for idx, c in enumerate(categories)}

    if split == "train":
        print("Classes detected:")
        for idx, c in enumerate(categories):
            print(f"  {idx}: {c['name']}")
        print()

    # Build image id → metadata map
    id_to_image = {img["id"]: img for img in data["images"]}

    # Group annotations by image_id
    from collections import defaultdict
    ann_by_image = defaultdict(list)
    for ann in data["annotations"]:
        if ann["category_id"] != 0:  # skip background
            ann_by_image[ann["image_id"]].append(ann)

    converted = 0
    skipped = 0

    for img_id, img_meta in id_to_image.items():
        stem = Path(img_meta["file_name"]).stem
        txt_path = labels_out / f"{stem}.txt"
        img_w = img_meta["width"]
        img_h = img_meta["height"]

        anns = ann_by_image.get(img_id, [])
        if not anns:
            # Write empty file so YOLO knows the image has no objects
            txt_path.write_text("")
            skipped += 1
            continue

        lines = []
        for ann in anns:
            cls_id = id_to_class.get(ann["category_id"])
            if cls_id is None:
                continue
            # COCO bbox: [x_top_left, y_top_left, width, height]
            bx, by, bw, bh = ann["bbox"]
            cx = (bx + bw / 2) / img_w
            cy = (by + bh / 2) / img_h
            nw = bw / img_w
            nh = bh / img_h
            # Clamp to [0, 1]
            cx = max(0.0, min(1.0, cx))
            cy = max(0.0, min(1.0, cy))
            nw = max(0.0, min(1.0, nw))
            nh = max(0.0, min(1.0, nh))
            lines.append(f"{cls_id} {cx:.6f} {cy:.6f} {nw:.6f} {nh:.6f}")

        txt_path.write_text("\n".join(lines))
        converted += 1

    print(f"[{split}] {converted} labelled  |  {skipped} empty  →  {labels_out}")


if __name__ == "__main__":
    for split in SPLITS:
        convert_split(split)
    print("\nDone. You can now run: python train.py")
