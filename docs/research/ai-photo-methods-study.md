# AI Photo Studio Features & Best-vs-Weak Methods Study

**Date:** 2026-12-17  
**Target hardware:** Single-user workstation (NVIDIA RTX 3090 24 GB VRAM) with CPU fallback via ONNX Runtime (`CPUExecutionProvider`).  
**Goal:** Enable full modern mobile-studio photo workflows inside SIQE Studio—reusing proven open-source models and libraries instead of building from scratch, while choosing methods that deliver flagship visual quality rather than blurry, artifact-heavy shortcuts.

---

## 1. Core Principle: Same Feature Name ≠ Same Result

Two photo apps can both advertise *"AI Enhance"* or *"Remove Object"* and produce radically different quality:

| Failure mode when picking the wrong method | Why it looks bad | How to avoid it |
|---|---|---|
| **Single-step bilinear/sharpen "enhance"** | Amplifies JPEG ringing and sensor noise instead of recovering real texture. | Use degradation-aware super-resolution (**Real-ESRGAN / SwinIR / HAT / SUPIR**) tuned to real camera compression and lens blur. |
| **Naïve PatchMatch / TELEA object erase** | Smears repeating textures across complex backgrounds, leaving ghost seams. | Use Fast Fourier Convolutions (**LaMa**) for quick CPU fills, and **diffusion masked inpainting (`FLUX.1-Fill-dev` / `Qwen-Image-Edit`)** for semantic scenes. |
| **Low-res saliency cutout (320×320 U²-Net)** | Halos around hair, fur, semi-transparent glass, and motion blur. | Run high-res dichotomous segmentation (**ISNet / BiRefNet @ 1024×1024**) with edge alpha matting (`ViTMatte`). |
| **Naive color LUT or global histogram stretch** | Clips highlights, shifts skin tones orange/green, bands 8-bit gradients. | Execute geometry + tonal math in linear/working space (**`libvips`** via SIQE's existing `siqe.imaging.edits` pipeline) with highlight/shadow recovery and skin-preserving vibrance. |

---

## 2. Feature-by-Feature Comparison (Weak vs Best Open-Source Methods)

### A. Image Enhancement (Super-Resolution, Denoise, Deblur, Face Restoration)

| Capability | Already in SIQE | Weak / Bad Method | Best Open-Source Method (and Existing Library) | RTX 3090 / CPU Notes | Licence |
|---|---|---|---|---|---|
| **Upscale / Restore (`×2` / `×4`)** | `Real-ESRGAN x4plus`, `x2plus`, `General v3`, `SwinIR-M`, `SIQE Classic ×3` (`spandrel`) | Bicubic + Unsharp Mask, legacy SRCNN/EDSR trained only on clean bicubic data (fails completely on JPEG/noisy phone shots) | **Photographic fidelity:** `HAT-L` / `SwinIR` via [`spandrel`](https://github.com/chaiNNer-org/spandrel) (non-generative). **Heavily compressed / blurry salvage:** **SUPIR** or **FaithDiff** (diffusion restoration with ControlNet-style fidelity). | Spandrel tiled pipeline already built (`siqe.ai.tiling`); RTX 3090 runs `Real-ESRGAN`/`HAT` in ~1–3 s/MP. | BSD-3 / Apache-2.0 (`spandrel`: MIT) |
| **Camera Denoising (`×1`)** | `SCUNet denoise` (`spandrel`) | Bilateral filter / OpenCV `fastNlMeansDenoisingColored` (plastic "watercolor skin") | **SCUNet (real noise)** or **Restormer / NAFNet-SIDD** loaded through `spandrel` or ONNX Runtime. | Already built into catalog (`scunet-real-psnr`); CUDA via `torch`, CPU tiled. | Apache-2.0 / MIT |
| **Motion Blur / Out-of-Focus (`×1`)** | `NAFNet deblur` (ONNX, GoPro-trained) | Wiener deconvolution / sharpening kernel (severe halo ringing) | **NAFNet-REDS** / **FFTformer** / **DeblurDiff** (for heavy focus blur where pixels are lost). | `nafnet-deblur` works today on CPU & ORT CUDA; `FFTformer` upgrades heavy camera shake cleanly. | MIT / Apache-2.0 |
| **Face Restoration** | `GFPGAN v1.4` + `RetinaFace` | Over-smoothed beautify filters or unpaired GAN faces that change identity | **GFPGAN v1.4** (already integrated, commercial-safe) or **RestoreFormer++**; keep identity fidelity weight high instead of pure CodeFormer (note: CodeFormer carries S-Lab non-commercial licence). | Already integrated in `siqe.ai.manifest`; auto-runs with upscaling when toggled. | Apache-2.0 (GFPGAN) / MIT (RetinaFace) |
| **B&W Colorization** | `Colorize (SIGGRAPH 2017)` | Global sepia/gradient mapping or low-res 256×256 CNNs (washed-out grey fringes) | **DDColor** (ICCV 2023, multi-scale decoder) as an upgrade over SIGGRAPH17 for natural foliage, sky, and fabric saturation. | Fits easily in <4 GB VRAM; drop-in ONNX/PyTorch architecture. | Apache-2.0 (DDColor) / BSD-2-Clause |

---

### B. Remove Object, Replace Object & Add Object

| Capability | Already in SIQE | Weak / Bad Method | Best Open-Source Method (and Existing Library) | How to Wire Cleanly | Licence |
|---|---|---|---|---|---|
| **Remove Object (quick / clean background)** | `LaMa object eraser` (`inpainting_lama_2025jan.onnx`) + brush overlay (`EraseOverlay`) | OpenCV `INPAINT_TELEA` / `INPAINT_NS` (noticeable blur blob for anything >20 px wide) | **LaMa** (Fast Fourier Convolutions — excels on walls, water, sky, repetitive grass at **zero GPU requirement**), upgraded with optional **auto-expand dilated mask** + **SAM 2 click-to-select mask** instead of manual brushing alone. | Already wired in Enhance (`Erase objects`) and Flows (`erase` block). Adding **SAM 2 / SlimSAM** turns one tap on an object into a clean mask. | Apache-2.0 (LaMa, SAM 2) |
| **Remove Object (complex scene / behind reflections)** | *Gap — uses LaMa only* | Running LaMa with raw bounding boxes (copies half of adjacent cars/limbs) | **`FLUX.1-Fill-dev`** (via `diffusers` `FluxFillPipeline`) or **`Qwen-Image-Edit-2511`** masked removal: generates structurally consistent occluded geometry behind complex objects. | Runs on lazy GPU worker queue (~12–24 GB VRAM w/ FP8/GGUF on RTX 3090). | Qwen-Image-Edit-2511: Apache-2.0; FLUX.1-Fill-dev: FLUX Non-Commercial |
| **Replace Object** | *Gap (planned in P7)* | Plain SD 1.5 inpainting (seams, lighting mismatch, mutated hands/text) | **Instruction + Mask Dual Mode:** **1) `Qwen-Image-Edit-2511`** (prompt + image reference: *"replace the red mug with a matte ceramic teapot"*, preserves lighting & shadows), **2) `FLUX.1-Fill-dev`** (exact binary mask + prompt). | Reuse `diffusers` (`QwenImageEditPlusPipeline` / `FluxFillPipeline`) in `gpu_proc` (already planned in [phase7-model-packages.md](../plan/phase7-model-packages.md)). | Apache-2.0 (`Qwen-Image-Edit-2511`) |
| **Add Object** | *Gap (planned in P7)* | Copy-paste alpha stamping without cast shadows or color temperature matching | **Brush / Lasso Region + Prompt** into **`Qwen-Image-Edit-2511`** (supports **multiple reference images**, so you can place a specific product/object into a room photo) or **`IC-Light` / Shadow harmonization**. | Reuses `EraseOverlay` brush widget renamed to generic `MaskOverlay` (select region -> prompt -> optional reference image -> blend). | Apache-2.0 |

---

### C. Background Removal, Cutouts & Subject Selection

| Capability | Already in SIQE | Weak / Bad Method | Best Open-Source Method | Quality Difference | Licence |
|---|---|---|---|---|---|
| **Background Removal** | `ISNet background removal` (`isnet-general-use.onnx`) | Chroma keying / MediaPipe Selfie Segmentation (jagged ears, clipped fingers, halo glow) | **`BiRefNet`** (Bilateral Reference Network, 1024×1024 / 2048×2048 general & portrait weights) + **ONNX Runtime**; optionally refine hair edges with **ViTMatte**. | Clean hair strands, glass transparency, bicycles, and product shadows. Drop-in ONNX swap alongside ISNet (`~440 MB` FP16 ONNX). | MIT (`BiRefNet`) |
| **Click-to-Select Subject / Sky / Item** | *Gap* | Manual brush tracing only | **SAM 2.1 Tiny / Small** (encoder on GPU/CPU once per image, millisecond decoder per click/box). | Lets users tap *"Select jacket"*, *"Select sky"*, or *"Select person"* before Erase, Replace, or local Color Adjust. | Apache-2.0 |

---

### D. Full Adjustments & Classic Studio Controls (Zero-Hallucination Math)

Modern mobile studios (Lightroom Mobile, Apple Photos, Pixel Studio, Snapseed) rely **80% on deterministic, non-destructive color & geometry math** and **20% on generative AI**.

> **Key discovery in this repo:** SIQE **already implements** a complete non-destructive adjustment engine in [edits.py](file:///home/az_work/MainHub/SIQE/backend/src/siqe/imaging/edits.py) and [ops.py](file:///home/az_work/MainHub/SIQE/backend/src/siqe/imaging/ops.py) powered by **`libvips`**!
> It supports **Exposure (EV), Contrast, Highlights, Shadows, Whites, Blacks, Temperature, Tint, Vibrance, Saturation, Black & White, Sharpen (amount + radius), Vignette (amount + midpoint), Rotate (0/90/180/270), Flip H/V, and Normalized Crop** — currently reachable inside **Flows**, while removed from the single-image Enhance UI during S2!

| Feature | Existing / Missing | Best Implementation (Reuse Existing Stack) |
|---|---|---|
| **Light, Color, Detail, Vignette, Crop/Rotate/Flip** | **Already built in backend** (`siqe.imaging.edits` + `ops.py` + `POST/PATCH` flow edit ops); hidden from Enhance tab in S2 | Add an **Adjust** mode/tab or right-panel drawer in **Enhance** using SIQE's existing `EditDocument` schema + fast libvips preview endpoint (or client Canvas/WebGL preview + libvips final export). |
| **Selective Color / HSL Mixer & Tone Curves** | *Missing from `edits.py`* | Add `hsl` (8-band hue/sat/lum) and `curve` LUT ops to `siqe.imaging.edits` backed by `pyvips` 1D/3D LUT (`maplut`)—fast (<20 ms/image), zero AI hallucination. |
| **Auto-Enhance / One-Tap Balance** | *Missing* | Percentile highlight/shadow anchor + grey-world/retinex white balance blend (computes real sliders on `EditDocument` so the user can tweak what "Auto" chose!). |
| **Film Recipes / `.cube` 3D LUTs** | *Missing* | `pyvips` native ICC / 3D LUT application; users import standard `.cube` LUTs used across mobile/desktop photo editors. |
| **Generative Lighting & AI Bokeh (Mobile Studio Signatures)** | *Gap* | **Relighting:** [`IC-Light`](https://github.com/lllyasviel/IC-Light) (Apache-2.0) — relights foreground subjects onto a consistent light direction. **Portrait Blur:** **Depth Anything V2 Small/Base** (Apache-2.0) -> crisp depth map + physical disc bokeh blur (never haloes around shoulders). **AI Expand / Outpaint:** feed padded canvas mask to `FLUX.1-Fill-dev` or `Qwen-Image-Edit`. |

---

## 3. Summary Architecture Recommendation (Reusing Existing Libraries)

Instead of writing custom algorithms from scratch, wire proven engines behind SIQE's existing **lazy GPU worker (`siqe.workers.gpu_proc`)** + **`siqe.ai.tiling`** + **ONNX Runtime (`CUDAExecutionProvider` / `CPUExecutionProvider`)** + **`libvips` (`siqe.imaging.ops`)**:

1. **Immediate (No new ML dependencies — CPU/libvips + ONNX):**
   - Expose SIQE's existing **13+ `siqe.imaging.edits` adjustments + Crop/Rotate/Flip** directly inside **Enhance** (plus Auto-Enhance & `.cube` LUTs via `pyvips`).
   - Add **`BiRefNet`** (MIT, ONNX) for flagship cutout/hair quality alongside `ISNet`, and **`DDColor`** (Apache-2.0, ONNX) alongside `SIGGRAPH 2017`.
   - Add **one-click Model Preset Bundles** (*"Essentials Pack"*, *"Restoration Pack"*) on `/models`.

2. **Next (`torch` + `spandrel` + `diffusers` GPU packages on RTX 3090, per ADR 0010):**
   - Add **`SAM 2.1`** click-to-mask so Erase, Replace, Add, Cutout, and Depth Blur don't rely solely on tedious manual brush painting.
   - Add **Phase 7 (`siqe.ai.packages`):** **`Qwen-Image-Edit-2511`** (Apache-2.0, fits RTX 3090 24 GB in FP8/GGUF) to unlock **Replace Object**, **Add Object**, **Instruction Editing ("make it golden hour / remove reflections")**, and **Outpaint/Expand**; plus **Depth Anything V2** (Apache-2.0) for studio portrait bokeh and **IC-Light** (Apache-2.0) for relighting.
