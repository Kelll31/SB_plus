"""Create the smaller textures used by the flight from the locally stored CC0 maps."""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SOURCE = Path(__file__).resolve().parents[1] / 'build_source/public/images/industrial'
DESTINATION = SOURCE / 'r2'

DESTINATION.mkdir(exist_ok=True)
for source in sorted(SOURCE.glob('*.jpg')):
    if source.stem.endswith('-rough'):
        size, quality = 256, 77
    elif source.stem.endswith('-nor_gl'):
        size, quality = 512, 87
    else:
        size, quality = 1024, 83
    with Image.open(source) as image:
        texture = image.convert('RGB')
        texture.thumbnail((size, size), Image.Resampling.LANCZOS)
        texture.save(DESTINATION / f'{source.stem}.webp', quality=quality, method=6)

name = 'daylight-hdri.hdr'
sky = cv2.imread(str(SOURCE / name), cv2.IMREAD_UNCHANGED)
if sky is None:
    raise RuntimeError('Unable to read HDR sky')
height, width = sky.shape[:2]
smaller = cv2.resize(sky, (512, round(height * 512 / width)), interpolation=cv2.INTER_AREA)
if not cv2.imwrite(str(DESTINATION / name), smaller):
    raise RuntimeError('Unable to write HDR sky')

# Match the viewport's ACES grading in a higher-resolution sRGB sky.
# The smaller HDR continues to supply the lighting and reflections.
sky_view = cv2.resize(sky, (1024, round(height * 1024 / width)), interpolation=cv2.INTER_AREA)
rgb = sky_view[..., ::-1] * np.array([.94, .97, 1], dtype=np.float32) / .6
srgb_to_aces = np.array([[.59719, .076, .0284], [.35458, .90834, .13383], [.04823, .01566, .83777]], dtype=np.float32)
aces_to_srgb = np.array([[1.60475, -.10208, -.00327], [-.53108, 1.10813, -.07276], [-.07367, -.00605, 1.07602]], dtype=np.float32)
work = rgb @ srgb_to_aces
work = (work * (work + .0245786) - .000090537) / (work * (.983729 * work + .4329510) + .238081)
linear = np.clip(work @ aces_to_srgb, 0, 1)
encoded = np.where(linear <= .0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - .055)
Image.fromarray(np.rint(encoded * 255).astype(np.uint8)).save(DESTINATION / 'daylight-sky.webp', quality=86, method=6)

for asset in sorted(DESTINATION.iterdir()):
    print(asset.name, asset.stat().st_size)
