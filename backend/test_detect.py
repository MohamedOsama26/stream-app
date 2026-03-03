from ultralytics import YOLO
import os
from PIL import Image

model = YOLO(r'D:\WORK\NTI\training\stream-app\backend\models\scientific_devices.pt')
print('model classes', model.names)
img = r'D:\WORK\NTI\training\stream-app\server\uploads\mobile\cap-1772498949353-840516.jpg'
print('testing image', img, 'exists', os.path.exists(img))
res = model(img, conf=0.3)
print(res)
if res and len(res[0].boxes):
    b = res[0].boxes
    print('found', len(b), 'boxes')
    x1,y1,x2,y2 = b.xyxy[0].tolist()
    orig_h, orig_w = Image.open(img).size[1], Image.open(img).size[0]
    print('orig', orig_w, orig_h)
    sx = 640/orig_w; sy = 480/orig_h
    print('scaled coords', x1*sx, y1*sy, x2*sx, y2*sy, 'scale', sx, sy)
    print(b.conf, b.cls)
