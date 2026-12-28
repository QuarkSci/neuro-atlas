# pipeline

Raw inputs live in `data/raw/`, generated meshes in `public/meshes/` —
both gitignored. The per-source catalogues (`data/*.json`) and the merged
`src/data/parts.json` ARE committed, so the app builds without re-running
anything here. Re-run only when adding structures or on a fresh machine.

```bash
python3 -m venv pipeline/.venv && pipeline/.venv/bin/pip install numpy nibabel scikit-image trimesh fast-simplification pymeshlab rtree siibra
```

## 1. BodyParts3D → gross anatomy (379 parts)

`data/raw/bp3d/files.txt` (the mesh path index) and `MANIFEST.csv` come
from the Git-LFS mirror
[olivercase/body_parts_3d_api](https://github.com/olivercase/body_parts_3d_api);
`fetch_bp3d.py` reads `files.txt` and pulls each OBJ from
`https://media.githubusercontent.com/media/olivercase/body_parts_3d_api/main/<path>`.
The selection lives in three phase lists (phase 1 = first 77 structures,
phase 3 = vessels/nerves/skull/meninges, phase 4 = the 2026-09-20 gaps).
Caveat: the FMA id in the file NAME is reliable, the `fma_id` column of
MANIFEST.csv is not (it names the parent concept).

```bash
python3 pipeline/fetch_bp3d.py --list pipeline/bp3d_phase1.txt   # then phase3, phase4
pipeline/.venv/bin/python pipeline/bp3d_to_glb.py                # (1) un-aligned meshes
pipeline/.venv/bin/python pipeline/align_bp3d.py                 # 20 landmarks → pipeline/align_bp3d.json (RMS 5.3 mm)
pipeline/.venv/bin/python pipeline/bp3d_to_glb.py                # (2) aligned → public/meshes/gross + data/gross.json
```

One-sided vessels (BodyParts3D models most veins on the right only) get a
mirrored twin — mirror, then a right→left affine fitted on 97 bilateral
centroids (RMS 2.8 → 1.4 mm), with a check that no twin sinks deeper under the
opposite cortex than its original. Unpaired midline vessels are skipped; twins
carry `mirrorOf` and a `meshSource` saying they are mirrored:

```bash
pipeline/.venv/bin/python pipeline/mirror_vessels.py   # → public/meshes/gross/*-mirror.glb + data/gross_mirrored.json (needs trimesh)
python3 pipeline/build_catalogue.py                    # appends the twins to src/data/parts.json
```

## 2. Julich-Brain 3.1 (508 parts)

```bash
pipeline/.venv/bin/python pipeline/julich_to_glb.py   # siibra; first run downloads config (~7 min), then cached
```

## 3. neuroparc atlases — Brodmann, Desikan, Destrieux, Glasser, JHU

Source: [neurodata/neuroparc](https://github.com/neurodata/neuroparc),
`atlases/label/Human/`. Files are renamed on download (`<Atlas>.nii.gz`,
`<Atlas>.json`) because `volume_to_glb.py` expects the short names.

```bash
B=https://raw.githubusercontent.com/neurodata/neuroparc/master/atlases/label/Human
mkdir -p data/raw/neuroparc
for a in Brodmann Desikan Destrieux Glasser JHU DKT; do
  curl -sL -o data/raw/neuroparc/$a.nii.gz "$B/${a}_space-MNI152NLin6_res-1x1x1.nii.gz"
  curl -sL -o data/raw/neuroparc/$a.json   "$B/Metadata-json/${a}_space-MNI152NLin6_res-1x1x1.json"
done
for a in brodmann desikan destrieux glasser jhu; do
  pipeline/.venv/bin/python pipeline/volume_to_glb.py $a
done
```

## 4. Brainstem (`bstem`, 38 meshes) and cerebellum (`suit`, 32 meshes)

Allen Human Reference Atlas – 3D 2020 (CC BY 4.0) + Harvard Ascending
Arousal Network v2.0 (CC0) + SUIT/Diedrichsen 2009 (CC BY-NC 3.0).
See the docstring of `subcortical_to_glb.py` for what each label is.

```bash
mkdir -p data/raw/brainstem data/raw/suit
A=https://download.alleninstitute.org/informatics-archive/allen_human_reference_atlas_3d_2020/version_1
curl -sL -o data/raw/brainstem/allen_annotation_full.nii.gz "$A/annotation_full.nii.gz"
# -g is required: the URL contains [ ] which curl would otherwise treat as a glob
curl -sgL 'http://api.brain-map.org/api/v2/data/query.json?criteria=model::Structure,rma::criteria,[graph_id$eq16],rma::options[num_rows$eqall]' \
  | python3 -c 'import json,sys;json.dump(json.load(sys.stdin)["msg"],open("data/raw/brainstem/allen_ontology_graph16.json","w"))'
Z=https://zenodo.org/api/records/8161638/files
curl -sL -o data/raw/brainstem/AAN_Brainstem_MNI152_1mm_v2p0.nii "$Z/AAN_Brainstem_MNI152_1mm_v2p0.nii/content"
S=https://raw.githubusercontent.com/DiedrichsenLab/cerebellar_atlases/master/Diedrichsen_2009
curl -sL -o data/raw/suit/atl-Anatom_space-MNI_dseg.nii "$S/atl-Anatom_space-MNI_dseg.nii"
curl -sL -o data/raw/suit/atl-Anatom.tsv "$S/atl-Anatom.tsv"

pipeline/.venv/bin/python pipeline/subcortical_to_glb.py bstem
pipeline/.venv/bin/python pipeline/subcortical_to_glb.py suit
```

## 5. Merge everything → the app

```bash
pipeline/.venv/bin/python pipeline/build_catalogue.py   # data/*.json → src/data/parts.json (1672 parts, 9 layers)
```

## 6. Unified watertight pial surface (AG-19 / A-1)

Unifies the 55 gross `telencephalon` meshes (BodyParts3D, CC BY-SA 2.1 JP) into a
single watertight pial surface via 0.5 mm 3-axis ray-parity voxelization, Marching
Cubes, shrinkage-free Taubin smoothing, and topology-preserving quadric decimation
(`pymeshlab`, ≤ 600k faces), plus per-vertex nearest-gyrus labels:

```bash
pipeline/.venv/bin/python pipeline/tools/pial_surface.py   # → public/meshes/gross/pial-unified.glb (gitignored) + data/gross_pial_labels.json
pipeline/.venv/bin/python scripts/audit-pial.py            # verifies watertightness, volume (±3%), Hausdorff (HD95/HD99/HD100), and 100% labels
```

## 7. Nested meninges shells (AG-21 / A-3)

Requires `public/meshes/gross/pial-unified.glb` (AG-19). Builds four strictly
nested, non-intersecting shells (`pia`, `csf`, `arachnoid`, `dura`) matched to
the existing atlas dura under the cranial vault (≤ 1 mm) and literature layer
thicknesses (`src/or/anatomy/layers.ts`):

```bash
pipeline/.venv/bin/python pipeline/tools/meninges_shells.py   # → public/meshes/gross/meninges-{pia,csf,arachnoid,dura}.glb (gitignored)
pipeline/.venv/bin/python scripts/audit-meninges.py           # verifies 0 shell intersections, thickness ranges, and dura match <= 1 mm
```

## 8. Snapped & grown pial vessels (AG-20 / A-4)

Requires `public/meshes/gross/pial-unified.glb` (AG-19). Extracts 1D centerlines
and local radii from the 246 gross artery/vein meshes, snaps segments within
≤ 6 mm of the cortex onto the pial surface (with sulcal sinking and elastic
relaxation), optionally grows fine pial arterioles/venules via Space Colonization
+ Murray's Law (`pial_vessels_grow.py`), and enforces 0 self-intersections:

```bash
pipeline/.venv/bin/python pipeline/tools/vessel_snap.py --with-grown   # → public/meshes/gross/vessels-snapped.glb (gitignored)
pipeline/.venv/bin/python pipeline/tools/pial_vessels_grow.py          # standalone grown pial network → public/meshes/gross/pial-vessels-grown.glb
pipeline/.venv/bin/python scripts/audit-vessels.py                     # verifies >=95% adherence <=0.5mm, 0 self-intersections, <=1.5x faces
```

### 8b. Continuous vessel trees (AG-25 + RL-G1), used by the operating room

```bash
pipeline/.venv/bin/python pipeline/tools/pial_vessels_v2.py       # AG-25 on its own → public/meshes/gross/vessels-pial.glb (not needed for the next line)
pipeline/.venv/bin/python pipeline/tools/pial_vessels_smooth.py   # → public/meshes/gross/vessels-pial-smooth.glb (~15 s): arteries, veins, dural-arteries, dural-veins
pipeline/.venv/bin/python scripts/audit-vessel-gap.py public/meshes/gross/vessels-pial-smooth.glb      # floating ≤ 5 % (exact distance)
pipeline/.venv/bin/python scripts/audit-vessel-breaks.py public/meshes/gross/vessels-pial-smooth.glb   # how many pieces can be seen
```

Without this file the room falls back to `vessels-snapped.glb`.

## 9. Patient head for the operating room (RL-B B-2)

Input: `data/raw/mpfb2/base.obj` — CC0, from
`https://raw.githubusercontent.com/makehumancommunity/mpfb2/master/src/mpfb/data/3dobjs/base.obj` (gitignored). The outputs
`public/or/head/head.bin` + `head.json` (2.7 MB) are committed.

```
pipeline/.venv/bin/python pipeline/tools/head_fit.py   # fit to the skull meshes
node pipeline/tools/head_ao.mjs                        # bake ambient occlusion (run after every head_fit.py)
pipeline/.venv/bin/python scripts/audit-head.py        # bone through skin, vault thickness (slow: several minutes)
```

### RL-B3: the head in use (`public/or/head/head-b3.{bin,json}`)

```
pipeline/.venv/bin/python pipeline/tools/head_refit.py   # runs head_fit's fit(), then neck cover, lips, T-Table 2023 depths (≈ 4 min)
node pipeline/tools/head_ao.mjs head-b3                  # bake ambient occlusion
pipeline/.venv/bin/python scripts/audit-head.py          # bone through skin 0, vault, landmark depths against the table
NA_URL=http://localhost:3019/ NA_GPU=1 node scripts/audit-skin.mjs <out>   # atlas pixels leaking through the skin
NA_URL=http://localhost:3019/ NA_GPU=1 node scripts/audit-prep.mjs <out>   # clamp pins, shaved state, cost of the hair
```

## 10. Gross atlas additions (atlas/pro, 2026-12-24)

All read `src/data/parts.json` and the gross meshes; run from the repository root in this order.

```bash
pipeline/.venv/bin/python pipeline/complete_sides.py   # left/right halves of parts that existed on one side only → meshes/gross/sides/, data/gross_sides.json
python3 pipeline/build_catalogue.py
pipeline/.venv/bin/python pipeline/tissue_volume.py    # continuous tissue volume for the cut faces → meshes/volume/tissue.bin.gz, src/data/tissue.json
pipeline/.venv/bin/python pipeline/sulci.py            # 20 named sulci per side → meshes/gross/sulci/, data/gross_sulci.json
pipeline/.venv/bin/python pipeline/depth.py            # depth of each structure below the brain surface, mm → data/gross_depth.json
python3 pipeline/build_catalogue.py
pipeline/.venv/bin/python pipeline/neighbours.py       # what lies against each structure, % of its surface → src/data/neighbours.json (after build_catalogue.py)
```

`meshes/volume` must be rebuilt when the ids or meshes of the solid parts change (its label channel indexes `tissue.json`).
Without the volume the app falls back to the old per-mesh cut caps.

## 11. MRI plates (atlas/section-mri, 2026-12-24)

About 1.5 GB to download, 6.3 GB on disk; the output (75 webp, 0.85 MB) is committed.

```bash
mkdir -p data/raw/mri/icbm2009b_sym data/raw/mri/edlow7t
# T1, T2, PD: average brain, 0.5 mm (keep COPYING)
curl -Lo data/raw/mri/icbm2009b_sym/mni_icbm152_nlin_sym_09b_nifti.zip https://www.bic.mni.mcgill.ca/~vfonov/icbm/2009/mni_icbm152_nlin_sym_09b_nifti.zip
unzip -j data/raw/mri/icbm2009b_sym/mni_icbm152_nlin_sym_09b_nifti.zip -d data/raw/mri/icbm2009b_sym '*_t1_tal_*' '*_t2_tal_*' '*_pd_tal_*' '*COPYING'
# 7 T: one ex vivo brain, 0.2 mm, CC0
curl -Lo data/raw/mri/edlow7t/Synthesized_FLASH25_in_MNI_v2_200um.nii.gz https://s3.amazonaws.com/openneuro.org/ds002179/derivatives/sub-EXC004/processed_data/MNI/Synthesized_FLASH25_in_MNI_v2_200um.nii.gz
gunzip -k data/raw/mri/edlow7t/Synthesized_FLASH25_in_MNI_v2_200um.nii.gz
pipeline/.venv/bin/python pipeline/tools/mri_slices.py   # → public/sections/mri/*.webp, src/data/sections/mri.json
```

The planes come from `section_frames.json` (`scripts/export-section-frames.mjs`), like the BigBrain slices: rerun both cutters when a plane moves.

## 12. Whole-head MRI and arterial territories (atlas/use-anywhere, 2026-12-24)

Uses the ICBM files of step 11, the Allen labels of `bstem`, the meshes and `meshes/volume`. The output (about 9 MB) is committed. In this order:

```bash
pipeline/.venv/bin/python pipeline/tools/mri_volume.py             # → public/mri/ (scan, labels, head and brain mask), src/data/mri-volume.json
pipeline/.venv/bin/python pipeline/tools/arterial_territories.py   # → public/stroke/fed.bin.gz, src/data/stroke-tree.json, stroke-index.json
pipeline/.venv/bin/python pipeline/tools/mri_territories.py        # → public/mri/fed.bin.gz, src/data/mri-fit.json, adds to stroke-index.json
```

After `mri_volume.py` always rerun `mri_territories.py`: it shares its grid. Rerun the last two when artery or tissue meshes, or the ids in `tissue.json`, change.

## Standalone preview (no app build)

```bash
python3 -m http.server 3018   # then /pipeline/preview/index.html?layers=gross,julich&opacity=gross:0.22
```

## Licence notes

- Rejected, no redistribution allowed: **Brainstem Navigator** (MGH, 31
  nuclei) and the **USC brainstem connectome atlas** (Tang 2018) — both
  say "YOU MAY NOT DISTRIBUTE … files or of information derived from them".
  Read the NITRC agreement page before downloading: `curl` returns the
  agreement HTML, not the zip.
- SUIT: the repo README says CC BY, but `tpl-SUIT/LICENSE` says
  **CC BY-NC 3.0** — the licence file wins, and that is what we record.
