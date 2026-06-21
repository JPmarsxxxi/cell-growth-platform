import cv2
import numpy as np
from pathlib import Path

DEVICE_DIR = Path(__file__).parent


def load_image(path) -> np.ndarray:
    """Read an image in grayscale, failing loudly if it can't be read."""
    image = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    if image is None:
        raise FileNotFoundError(f"Could not read image at: {path}")
    return image


def cell_mask(image: np.ndarray, window: int = 7) -> np.ndarray:
    """Return a binary mask (255 = cell) from a grayscale image.

    Cells are textured (busy), background is smooth, so we use local
    standard deviation to separate them, threshold, then clean up.
    """
    # 1. Texture: local standard deviation highlights cells, not background.
    f = image.astype(np.float32)
    local_mean = cv2.blur(f, (window, window))
    local_mean_sq = cv2.blur(f ** 2, (window, window))
    variance = local_mean_sq - local_mean ** 2
    variance[variance < 0] = 0                      # clamp float rounding
    texture = np.sqrt(variance)
    texture = cv2.normalize(texture, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)

    # 2. Threshold: Otsu picks the cell/background cutoff automatically.
    _, mask = cv2.threshold(texture, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    # 3. Clean: remove small specks, then fill small holes.
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    return mask


def measure_confluence(image: np.ndarray, window: int = 7) -> float:
    """Confluence = % of the surface covered by cells (white pixels / total)."""
    mask = cell_mask(image, window)
    return 100 * float((mask == 255).sum()) / mask.size


def overlay_cells(image: np.ndarray, window: int = 7) -> np.ndarray:
    """Contrast-enhanced image with detected cells tinted green (BGR)."""
    mask = cell_mask(image, window)
    enhanced = cv2.equalizeHist(image)                 # boost contrast so cells show
    color = cv2.cvtColor(enhanced, cv2.COLOR_GRAY2BGR)
    tint = color.copy()
    tint[mask == 255] = (0, 255, 0)                    # green where cells detected
    return cv2.addWeighted(color, 0.6, tint, 0.4, 0)   # blend overlay onto image


# Demo: runs only when this file is executed directly, not when imported.
if __name__ == "__main__":
    path = DEVICE_DIR / "data/A172/10k/A6-1_181024_1315.png"
    image = load_image(path)
    confluence = measure_confluence(image)
    print(f"{path.name}: confluence {confluence:.1f}%")
