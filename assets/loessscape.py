import numpy as np, pandas as pd, torch
from pathlib import Path
from PIL import Image

CODES = [12, 13, 21, 31, 32, 33, 43, 51, 52, 53, 54, 61, 62, 71]
INDEX = np.full(256, 255, np.uint8)
INDEX[CODES] = np.arange(14)            # class code -> 0..13; 255 stays 255 (ignored)

class LoessScape(torch.utils.data.Dataset):
    """region: 'A' or 'B'; level: '0.475', '0.95' or '1.9';
    split: 'train' or 'val' in the training region, 'test' = the whole region."""
    def __init__(self, root, region, level, split):
        self.root, self.region, self.level, self.split = Path(root), region, level, split
        self.other = "B" if region == "A" else "A"  # its labels are needed to leave out the strip
        assert split != "test" or (self.root / f"region{self.other}/{level}/labels").is_dir()
        t = pd.read_csv(self.root / f"metadata/region{region}_tiles.csv", dtype={"level": str})
        t = t[(t.level == level) & ((t.split == split) | (split == "test"))]
        self.tiles = t.reset_index(drop=True)       # one row per tile; ix, iy = its position

    def read(self, region, kind, tile):
        f = self.root / f"region{region}/{self.level}/{kind}/region{region}_{self.level}_{tile}.tif"
        return np.array(Image.open(f)) if f.exists() else None

    def __len__(self):
        return len(self.tiles)

    def __getitem__(self, i):
        tile = self.tiles.tile[i]
        image = self.read(self.region, "images", tile)              # H x W x 3, RGB, 0-255
        label = INDEX[self.read(self.region, "labels", tile)]       # H x W, 0..13 or 255
        image[label == 255] = 0                     # as in the paper: pixels without labels are set to 0
        if self.split == "test":                    # leave out the strip labelled in both regions
            other = self.read(self.other, "labels", tile)
            if other is not None:
                label[other != 255] = 255
        # image scaled to 0-1; add the normalisation that your pre-trained weights expect
        return torch.from_numpy(image).permute(2, 0, 1) / 255, torch.from_numpy(label).long()
