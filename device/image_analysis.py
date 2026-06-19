import cv2
import numpy as np
from pathlib import Path

# Build the image path relative to THIS script's location, so the script
# works no matter which folder you run it from.
DEVICE_DIR = Path(__file__).parent
IMAGE_PATH = DEVICE_DIR / "data/A172/10k/A6-1_181024_1315.png"

# Load it in grayscale. An image becomes a 2D NumPy array of pixel
# brightness values (0 = black, 255 = white).
image = cv2.imread(str(IMAGE_PATH), cv2.IMREAD_GRAYSCALE)

# cv2.imread returns None on failure instead of raising — so check explicitly
# and fail loudly with a useful message.
if image is None:
    raise FileNotFoundError(f"Could not read image at: {IMAGE_PATH}")

print("Loaded:", IMAGE_PATH.name)
print("Shape (height, width):", image.shape)
print("Pixel value range:", image.min(), "to", image.max())

# --- Chunk 2: find the cells via local texture (standard deviation) ---

# Work in floating point so the maths is accurate.
img_float = image.astype(np.float32)

# Local average brightness in a NxN window around each pixel.
# Window size is a tradeoff: too small under-detects cells (noisy), too large
# inflates blob size. 7 keeps blobs close to true cell size; tune in validation.
window = 7
local_mean = cv2.blur(img_float, (window, window))

# Local average of the SQUARED brightness, same window.
local_mean_sq = cv2.blur(img_float ** 2, (window, window))

# variance = mean(x^2) - mean(x)^2 ; texture = sqrt(variance)
variance = local_mean_sq - local_mean ** 2
variance[variance < 0] = 0          # clamp tiny negatives from float rounding
texture = np.sqrt(variance)

# Save a viewable version (scaled to 0-255) so we can see the cells light up.
texture_view = cv2.normalize(texture, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
cv2.imwrite(str(DEVICE_DIR / "preview_texture.png"), texture_view)
print("Saved texture map -> preview_texture.png")

# --- Chunk 3: threshold the texture map into a binary cell mask ---

# Otsu's method automatically picks the cutoff that best separates the two
# pixel populations (smooth background vs textured cells), per image.
otsu_value, mask = cv2.threshold(
    texture_view, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU
)

cv2.imwrite(str(DEVICE_DIR / "preview_mask.png"), mask)
print(f"Otsu threshold chosen: {otsu_value:.0f}")
print("Saved binary mask -> preview_mask.png")

# --- Chunk 4: clean the mask with morphology ---

# A small elliptical "brush" used by the morphology operations.
kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))

# Opening (erode then dilate): remove small specks of background noise.
clean = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)

# Closing (dilate then erode): fill small holes inside the cell blobs.
clean = cv2.morphologyEx(clean, cv2.MORPH_CLOSE, kernel)

cv2.imwrite(str(DEVICE_DIR / "preview_clean.png"), clean)
print("Saved cleaned mask -> preview_clean.png")

# --- Chunk 5: compute confluence ---

# Confluence = fraction of the surface covered by cells = white pixels / total.
cell_pixels = int((clean == 255).sum())
total_pixels = clean.size
confluence = 100 * cell_pixels / total_pixels

print(f"Confluence: {confluence:.1f}%")
