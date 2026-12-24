# Original demo artwork

The demo cover illustrations and built-in avatars shipped under `public/` are
original artwork created for Shiyuan. They are licensed under the repository's
Apache License 2.0, like the rest of the project-authored content.

## Files

- `public/covers/mobile.jpg`, `pc.jpg`, `web.jpg`, `guide.jpg`, `bundle.jpg`
- `public/covers/article-mvp.jpg`, `vip.jpg`, `growth-topic.jpg`, `campaign.jpg`, `og-image.jpg`
- `public/avatars/builtin/*.svg` (16 avatars)
- `public/artwork-manifest.json` records the SHA-256 digest of every generated image

The artwork is procedural geometric illustration. It was drawn from shapes,
gradients and deterministic patterns defined in the generator. It does not
download, sample, trace or reproduce third-party photographs, fonts, games,
characters, logos or illustrations.

## Provenance

Generator: [`scripts/generate-original-artwork.py`](scripts/generate-original-artwork.py)

From the repository root:

```bash
python frontend/scripts/generate-original-artwork.py
```

The script uses the Python standard library for SVG files and Pillow for JPEG
rendering. Re-running it rewrites the files and their hashes in the manifest.
The output is deterministic for the same script and Pillow version.

## Alternatives for operators

These images are replaceable demo content. Operators may substitute their own
licensed artwork; product behavior does not depend on the particular drawings.
Do not add third-party images without recording their source, author, license
and attribution requirements.
