"""Crop transparent padding from an existing crest while retaining its colours."""
import argparse

from PIL import Image, ImageChops, ImageDraw, ImageOps

parser = argparse.ArgumentParser()
parser.add_argument("source")
parser.add_argument("output")
parser.add_argument("--max-size", type=int, default=240)
parser.add_argument("--alpha-cutoff", type=int, default=4)
parser.add_argument("--white-background", action="store_true",
                    help="Remove near-white margins connected to the outside of an opaque source")
args = parser.parse_args()

with Image.open(args.source) as original:
    image = original.convert("RGBA")
alpha = image.getchannel("A")
if args.white_background:
    # A one-pixel border gives the flood fill access to all four image edges.
    # White shapes enclosed by a crest outline remain unchanged.
    background = image.convert("RGB").point(lambda value: 255 if value >= 246 else 0)
    red, green, blue = background.split()
    white = ImageChops.multiply(ImageChops.multiply(red, green), blue)
    mask = ImageOps.expand(white, border=1, fill=255)
    ImageDraw.floodfill(mask, (0, 0), 128)
    exterior = mask.crop((1, 1, image.width + 1, image.height + 1))
    alpha = ImageChops.multiply(alpha, exterior.point(lambda value: 0 if value == 128 else 255))
visible = alpha.point(lambda opacity: opacity if opacity > args.alpha_cutoff else 0)
bounds = visible.getbbox()
if bounds is None:
    parser.error("The image has no visible crest")
image.putalpha(visible)
image = image.crop(bounds)
image.thumbnail((args.max_size, args.max_size), Image.Resampling.LANCZOS)
image.save(args.output, lossless=True, method=6)
print(f"{args.output}: {image.width} × {image.height}")
