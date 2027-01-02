# LoessScape: A Two-Region, Three-Resolution Land-Cover Dataset

**[Homepage](https://anyun-hy.github.io/LoessScape/)** · **[Paper (preprint)](https://doi.org/10.31223/X55245)** · **[Download from Zenodo](https://doi.org/10.5281/zenodo.25781043)** · **[Use it in your model](https://anyun-hy.github.io/LoessScape/#use)**

LoessScape is a dataset for land-use and land-cover segmentation. It covers two complete, fully labelled regions of loess
hills and gullies, about 2,085 and 521 km², each serving as the unseen region for the other. Each region was labelled by
hand separately at three resolution levels (0.475, 0.95 and 1.9 m) in 14 classes. Predictions on image tiles can be
reassembled by position into a map of the entire region and compared with the labels.

![Human labels of the two regions](assets/fig03.jpg)

## Quick start

1. Download the archives that you need and `labels.zip` and `metadata.zip` from
   [Zenodo](https://doi.org/10.5281/zenodo.25781043), and unpack them all into one folder named
   `LoessScape`.
2. Copy [`assets/loessscape.py`](assets/loessscape.py) next to your script. It holds a PyTorch dataset class:

```python
from loessscape import LoessScape

train = LoessScape("LoessScape", "A", "0.95", "train")
val   = LoessScape("LoessScape", "A", "0.95", "val")
test  = LoessScape("LoessScape", "B", "0.95", "test")   # the whole of Region B
image, label = train[0]                                 # 3 x 512 x 512 in 0-1; 512 x 512 in 0..13, 255 = ignore
```

3. [`assets/wmq.py`](assets/wmq.py) calculates WMQ from one predicted file per tile, named like the label file and
   holding class codes. It gives the whole-map version and the tile version, whose scores are not compared with each
   other:

```
python wmq.py --data LoessScape --region B --level 0.95 --pred my_predictions --version both
```

The homepage describes the file format, the division of the data, how to join predictions into a map, and the results of
15 supervised and six domain-adaptation methods.

## Licence

LoessScape is released under the [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) licence. The
code (`loessscape.py` and `wmq.py`) is released under the same licence. The underlying base imagery is derived from
Google satellite imagery and remains subject to the
[Google Maps / Google Earth Terms of Service](https://www.google.com/help/terms_maps/).

## Citation

The paper (preprint, not yet peer reviewed):

```bibtex
@misc{wang2027loessscape,
  author    = {Wang, Junjie and Jiang, Ping and Liu, Gang and Wang, Quan and Liu, Hanye and Xu, Lihui and Liu, Sijun and Lei, Xin},
  title     = {{LoessScape}: A Two-Region, Three-Resolution Land-Cover Dataset Linking Model Training to Complete Maps of Unseen Regions},
  year      = {2027},
  publisher = {EarthArXiv},
  note      = {Preprint},
  doi       = {10.31223/X55245}
}
```

The dataset:

```bibtex
@misc{wang2026loessscape,
  author    = {Wang, Junjie and others},
  title     = {{LoessScape}: A Two-Region, Three-Resolution Land-Cover Dataset},
  year      = {2026},
  publisher = {Zenodo},
  version   = {1.0},
  doi       = {10.5281/zenodo.25781043}
}
```

## Contact

Junjie Wang, jj_wang@stu.xidian.edu.cn
