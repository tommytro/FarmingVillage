Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class HighlandProcessor {
    // Locked Clear-Sky Highland 40 Master Palette (+ exact hero skin/hair & campfire flame core from reference)
    static readonly Color[] PALETTE = new Color[] {
        // Ink & Daylight Specular
        Hex("#1E2024"), Hex("#34363C"), Hex("#585856"), Hex("#F5F2E0"),
        // Highland Meadow Grass
        Hex("#325432"), Hex("#4E7B3C"), Hex("#72A44C"), Hex("#98C462"), Hex("#B0D676"),
        // Pine, Cypress & Canopy Foliage
        Hex("#1E322C"), Hex("#2E4E38"), Hex("#446E3C"), Hex("#669448"),
        // Earth & Tilled Soil
        Hex("#503B2E"), Hex("#7E644C"), Hex("#B4A078"), Hex("#D8CCA4"),
        // Slate, Cobble & Plaster / Canvas
        Hex("#4A4D50"), Hex("#6E706C"), Hex("#9E9C8E"), Hex("#CFCBB6"), Hex("#ECEAD8"),
        // Rustic Brick & Clay
        Hex("#542826"), Hex("#843E34"), Hex("#B45E4A"), Hex("#D6886E"),
        // Weathered Timber, Workbench Cedar & Hair (sampled directly from concept art crate/workbench/trunks)
        Hex("#3A2522"), Hex("#5C3C32"), Hex("#6E4730"), Hex("#805744"), Hex("#9A6B46"), Hex("#A87B5E"), Hex("#C09266"),
        // Highland Water Teal
        Hex("#2E5664"), Hex("#528C94"), Hex("#92C8C8"),
        // Accents (Cobalt, Crimson, Hearth Amber, Crop Green)
        Hex("#2A4C72"), Hex("#4678A8"),
        Hex("#842C2C"), Hex("#C24A44"),
        Hex("#BD7E26"), Hex("#EAB444"), Hex("#F6D878"),
        Hex("#486E34"), Hex("#749C4C"),
        // Hero skin tones sampled from palette_h2_clear_highland.jpg
        Hex("#F5C794"), Hex("#DC9E74")
    };

    static Color Hex(string h) {
        return ColorTranslator.FromHtml(h);
    }

    public static Color SnapPalette(Color c) {
        int bestIdx = 0;
        long bestDist = long.MaxValue;
        int r1 = c.R, g1 = c.G, b1 = c.B;
        for (int i = 0; i < PALETTE.Length; i++) {
            Color p = PALETTE[i];
            long dr = r1 - p.R;
            long dg = g1 - p.G;
            long db = b1 - p.B;
            // Perceptual redmean-weighted distance keeps greens/skins/stones cleanly separated
            long rMean = (r1 + p.R) / 2;
            long dist = (((512 + rMean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rMean) * db * db) >> 8);
            if (dist < bestDist) {
                bestDist = dist;
                bestIdx = i;
            }
        }
        Color best = PALETTE[bestIdx];
        return Color.FromArgb(c.A, best.R, best.G, best.B);
    }

    static bool IsMagentaKey(Color c) {
        int r = c.R, g = c.G, b = c.B;
        int minRB = Math.Min(r, b);
        if (minRB - g >= 52 && r >= 130 && b >= 130) return true;
        if (r >= 195 && b >= 175 && g <= 135) return true;
        return false;
    }

    static bool IsMagentaFringe(Color c) {
        int r = c.R, g = c.G, b = c.B;
        int minRB = Math.Min(r, b);
        return (minRB - g >= 22 && r > g + 20 && b > g + 20);
    }

    public static Bitmap KeyOutMagenta(Bitmap src, Rectangle cropRect) {
        int w = cropRect.Width, h = cropRect.Height;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        bool[,] opaque = new bool[w, h];
        Color[,] cols = new Color[w, h];

        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                Color c = src.GetPixel(cropRect.X + x, cropRect.Y + y);
                cols[x, y] = c;
                opaque[x, y] = !IsMagentaKey(c);
            }
        }

        // Remove 1px bright magenta JPEG halo & convert dark magenta fringe to crisp #1E2024 ink
        bool[,] cleaned = (bool[,])opaque.Clone();
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (!opaque[x, y]) continue;
                bool touchesTrans = false;
                for (int dy = -1; dy <= 1 && !touchesTrans; dy++) {
                    for (int dx = -1; dx <= 1; dx++) {
                        int nx = x + dx, ny = y + dy;
                        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !opaque[nx, ny]) {
                            touchesTrans = true; break;
                        }
                    }
                }
                if (touchesTrans && IsMagentaFringe(cols[x, y])) {
                    Color c = cols[x, y];
                    double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                    if (lum > 92) cleaned[x, y] = false;
                    else cols[x, y] = Color.FromArgb(255, 30, 32, 36);
                }
            }
        }

        // Strip tiny isolated 1-4px magenta compression specks floating outside the main sprite
        for (int y = 1; y < h - 1; y++) {
            for (int x = 1; x < w - 1; x++) {
                if (!cleaned[x, y]) continue;
                int neighbors = 0;
                for (int dy = -1; dy <= 1; dy++)
                    for (int dx = -1; dx <= 1; dx++)
                        if ((dx != 0 || dy != 0) && cleaned[x + dx, y + dy]) neighbors++;
                if (neighbors <= 1) cleaned[x, y] = false;
            }
        }

        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (cleaned[x, y]) {
                    Color c = cols[x, y];
                    if (IsMagentaFringe(c)) c = Color.FromArgb(255, 30, 32, 36);
                    dst.SetPixel(x, y, Color.FromArgb(255, c.R, c.G, c.B));
                } else {
                    dst.SetPixel(x, y, Color.FromArgb(0, 0, 0, 0));
                }
            }
        }
        return dst;
    }

    public static Bitmap TightCrop(Bitmap src) {
        int minX = src.Width, minY = src.Height, maxX = -1, maxY = -1;
        for (int y = 0; y < src.Height; y++) {
            for (int x = 0; x < src.Width; x++) {
                if (src.GetPixel(x, y).A > 128) {
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (x > maxX) maxX = x;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < minX || maxY < minY) return new Bitmap(1, 1, PixelFormat.Format32bppArgb);
        int cw = maxX - minX + 1, ch = maxY - minY + 1;
        Bitmap outBmp = new Bitmap(cw, ch, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(outBmp)) {
            g.DrawImage(src, new Rectangle(0, 0, cw, ch), new Rectangle(minX, minY, cw, ch), GraphicsUnit.Pixel);
        }
        return outBmp;
    }

    public static Bitmap DownscaleAndQuantize(Bitmap src, int targetH, int pad) {
        double scale = (double)targetH / src.Height;
        int targetW = Math.Max(1, (int)Math.Round(src.Width * scale));
        Bitmap dst = new Bitmap(targetW + pad * 2, targetH + pad * 2, PixelFormat.Format32bppArgb);

        for (int oy = 0; oy < targetH; oy++) {
            int iy0 = Math.Max(0, (int)Math.Floor(oy / scale));
            int iy1 = Math.Min(src.Height, Math.Max(iy0 + 1, (int)Math.Ceiling((oy + 1) / scale)));
            for (int ox = 0; ox < targetW; ox++) {
                int ix0 = Math.Max(0, (int)Math.Floor(ox / scale));
                int ix1 = Math.Min(src.Width, Math.Max(ix0 + 1, (int)Math.Ceiling((ox + 1) / scale)));

                int total = 0, darkCount = 0;
                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++) {
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        Color c = src.GetPixel(x, y);
                        if (c.A > 128) {
                            samples.Add(c);
                            double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                            if (lum < 54) darkCount++;
                        }
                    }
                }

                if (samples.Count * 100 < total * 42 || samples.Count == 0) continue;

                // Preserve crisp 1px #1E2024 outlines cleanly
                int outlineThresh = targetH <= 50 ? 44 : 38;
                if (darkCount * 100 >= samples.Count * outlineThresh) {
                    dst.SetPixel(ox + pad, oy + pad, Color.FromArgb(255, 30, 32, 36));
                    continue;
                }

                // Pick median-luminance sample (preserves crisp pixel clusters, avoids blurry averaging!)
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                Color picked = samples[samples.Count / 2];
                if (IsMagentaFringe(picked)) picked = Color.FromArgb(255, 30, 32, 36);
                dst.SetPixel(ox + pad, oy + pad, SnapPalette(Color.FromArgb(255, picked.R, picked.G, picked.B)));
            }
        }
        return dst;
    }

    // Seamless pixel-art ground swatch: downscale, make tile-wrapping smooth at borders, & hard-lock to palette!
    public static Bitmap ProcessSeamlessGround(Bitmap src, Rectangle crop, int outW, int outH) {
        Bitmap raw = new Bitmap(outW, outH, PixelFormat.Format32bppArgb);
        double sxScale = (double)crop.Width / outW;
        double syScale = (double)crop.Height / outH;

        for (int oy = 0; oy < outH; oy++) {
            int iy0 = crop.Y + Math.Max(0, (int)Math.Floor(oy * syScale));
            int iy1 = crop.Y + Math.Min(crop.Height, Math.Max(iy0 - crop.Y + 1, (int)Math.Ceiling((oy + 1) * syScale)));
            for (int ox = 0; ox < outW; ox++) {
                int ix0 = crop.X + Math.Max(0, (int)Math.Floor(ox * sxScale));
                int ix1 = crop.X + Math.Min(crop.Width, Math.Max(ix0 - crop.X + 1, (int)Math.Ceiling((ox + 1) * sxScale)));

                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++)
                    for (int x = ix0; x < ix1; x++)
                        samples.Add(src.GetPixel(x, y));

                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                raw.SetPixel(ox, oy, samples[samples.Count / 2]);
            }
        }

        // Cross-blend 12px opposite edges via offset-shifted dithered mask so wrapping has ZERO visible seams!
        Bitmap seamless = new Bitmap(outW, outH, PixelFormat.Format32bppArgb);
        int margin = 12;
        for (int y = 0; y < outH; y++) {
            int sy = (y + outH / 2) % outH;
            double wy = 1.0;
            if (y < margin) wy = (double)y / margin;
            else if (y >= outH - margin) wy = (double)(outH - 1 - y) / margin;

            for (int x = 0; x < outW; x++) {
                int sx = (x + outW / 2) % outW;
                double wx = 1.0;
                if (x < margin) wx = (double)x / margin;
                else if (x >= outW - margin) wx = (double)(outW - 1 - x) / margin;

                double wEdge = Math.Min(wx, wy);
                // Deterministic pixel-cluster threshold (preserves crisp pixel art instead of blurry alpha fade!)
                double h = (((x * 374761393 + y * 668265263) ^ (x * 13)) & 255) / 255.0;
                Color picked = (wEdge >= 0.99 || wEdge > h * 0.85) ? raw.GetPixel(x, y) : raw.GetPixel(sx, sy);
                seamless.SetPixel(x, y, SnapPalette(Color.FromArgb(255, picked.R, picked.G, picked.B)));
            }
        }
        raw.Dispose();
        return seamless;
    }

    public static Bitmap QuantizeExisting(Bitmap src) {
        Bitmap dst = new Bitmap(src.Width, src.Height, PixelFormat.Format32bppArgb);
        for (int y = 0; y < src.Height; y++) {
            for (int x = 0; x < src.Width; x++) {
                Color c = src.GetPixel(x, y);
                if (c.A < 128) dst.SetPixel(x, y, Color.FromArgb(0, 0, 0, 0));
                else dst.SetPixel(x, y, SnapPalette(Color.FromArgb(255, c.R, c.G, c.B)));
            }
        }
        return dst;
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$spriteOut = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites"
$terrainOut = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\terrain"
$conceptPath = "c:\Users\tocot\Documents\Projects\FarmingVillage\docs\concept-art\palettes\palette_h2_clear_highland.jpg"

function ExtractSprite($srcBmp, $rx, $ry, $rw, $rh, $targetH, $outPath) {
    $rect = New-Object System.Drawing.Rectangle(
        [int]($srcBmp.Width * $rx),
        [int]($srcBmp.Height * $ry),
        [int]($srcBmp.Width * $rw),
        [int]($srcBmp.Height * $rh)
    )
    $keyed = [HighlandProcessor]::KeyOutMagenta($srcBmp, $rect)
    $cropped = [HighlandProcessor]::TightCrop($keyed)
    $final = [HighlandProcessor]::DownscaleAndQuantize($cropped, $targetH, 1)
    $final.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("Saved {0} ({1}x{2})" -f (Split-Path $outPath -Leaf), $final.Width, $final.Height)
    $keyed.Dispose(); $cropped.Dispose()
    return $final
}

# 1. Camp Centerpiece Sheet (2x2)
$campSrc = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "camp_spritesheet_highland_1797811594203.jpg"))
$sTent     = ExtractSprite $campSrc 0.00 0.00 0.52 0.52 92 (Join-Path $spriteOut "camp_tent.png")
$sFire     = ExtractSprite $campSrc 0.52 0.00 0.48 0.52 56 (Join-Path $spriteOut "campfire.png")
$sBench    = ExtractSprite $campSrc 0.00 0.52 0.50 0.48 44 (Join-Path $spriteOut "camp_bench.png")
$sSupplies = ExtractSprite $campSrc 0.50 0.52 0.50 0.48 44 (Join-Path $spriteOut "camp_supplies.png")
$campSrc.Dispose()

# 2. Forest Pond & Rocks Sheet (Top pond + Bottom 3-col)
$waterSrc = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "highland_forest_water_spritesheet_v2_1797811627175.jpg"))
$sPond    = ExtractSprite $waterSrc 0.05 0.04 0.90 0.55 112 (Join-Path $spriteOut "forest_pond.png")
$sBoulder = ExtractSprite $waterSrc 0.02 0.60 0.32 0.38  42 (Join-Path $spriteOut "boulder_cluster.png")
$sLog     = ExtractSprite $waterSrc 0.34 0.60 0.34 0.38  46 (Join-Path $spriteOut "fallen_log.png")
$sStump   = ExtractSprite $waterSrc 0.68 0.60 0.30 0.38  36 (Join-Path $spriteOut "tree_stump.png")
$waterSrc.Dispose()

# 3. Forest Trees & Foliage Sheet (2 rows x 3 cols)
$natSrc = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "highland_forest_nature_sheet_1797811594340.jpg"))
$sOak      = ExtractSprite $natSrc 0.00 0.00 0.36 0.66 134 (Join-Path $spriteOut "forest_oak.png")
$sWoodland = ExtractSprite $natSrc 0.36 0.00 0.32 0.66 118 (Join-Path $spriteOut "forest_woodland.png")
$sPine     = ExtractSprite $natSrc 0.68 0.00 0.32 0.66 128 (Join-Path $spriteOut "forest_pine.png")
$sBerry    = ExtractSprite $natSrc 0.00 0.66 0.34 0.34  40 (Join-Path $spriteOut "berry_bush.png")
$sFern     = ExtractSprite $natSrc 0.34 0.66 0.33 0.34  32 (Join-Path $spriteOut "fern_flowers.png")
$sMush     = ExtractSprite $natSrc 0.67 0.66 0.33 0.34  26 (Join-Path $spriteOut "mushrooms.png")
$natSrc.Dispose()

# 4. Concept-Matched Seamless Ground Atlas (2x2)
$gSrc = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "highland_ground_atlas_2x2_v3_1797811645744.jpg"))
$hw = [int]($gSrc.Width / 2); $hh = [int]($gSrc.Height / 2); $in = 10
$qw = $hw - ($in * 2); $qh = $hh - ($in * 2)
$x2 = $hw + $in; $y2 = $hh + $in
$tGrass  = [HighlandProcessor]::ProcessSeamlessGround($gSrc, [System.Drawing.Rectangle]::new($in, $in, $qw, $qh), 160, 160)
$tMoss   = [HighlandProcessor]::ProcessSeamlessGround($gSrc, [System.Drawing.Rectangle]::new($x2, $in, $qw, $qh), 160, 160)
$tDirt   = [HighlandProcessor]::ProcessSeamlessGround($gSrc, [System.Drawing.Rectangle]::new($in, $y2, $qw, $qh), 160, 160)
$tStones = [HighlandProcessor]::ProcessSeamlessGround($gSrc, [System.Drawing.Rectangle]::new($x2, $y2, $qw, $qh), 160, 160)
$tGrass.Save((Join-Path $terrainOut "forest_grass.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$tMoss.Save((Join-Path $terrainOut "forest_moss.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$tDirt.Save((Join-Path $terrainOut "forest_dirt.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$tStones.Save((Join-Path $terrainOut "forest_stones.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Saved seamless palette-locked terrain swatches: forest_grass, forest_moss, forest_dirt, forest_stones (160x160)"
$gSrc.Dispose()

# 5. Palette-lock existing hero_se & hero_ne + cypress so hero matches new forest assets 100%
foreach ($name in @("hero_se.png", "hero_ne.png", "tree_cypress.png")) {
    $p = Join-Path $spriteOut $name
    $orig = [System.Drawing.Bitmap]::FromFile($p)
    $q = [HighlandProcessor]::QuantizeExisting($orig)
    $orig.Dispose()
    $q.Save($p, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("Palette-locked {0}" -f $name)
    $q.Dispose()
}
$sHero = [System.Drawing.Bitmap]::FromFile((Join-Path $spriteOut "hero_se.png"))

# 6. MANDATORY 1:1 SIDE-BY-SIDE CONCEPT MATCH QA SHEET (Guardrail #4!)
# Left: 320x270 1x native-scale crop of palette_h2_clear_highland.jpg (672x378 = exact 1x logical density!)
# Right: 320x270 1x live-scale composite of our new palette-locked forest clearing assets!
$conceptRaw = [System.Drawing.Bitmap]::FromFile($conceptPath)
$concept1x = New-Object System.Drawing.Bitmap(672, 378)
$cg1 = [System.Drawing.Graphics]::FromImage($concept1x)
$cg1.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$cg1.DrawImage($conceptRaw, 0, 0, 672, 378)
$cg1.Dispose(); $conceptRaw.Dispose()

$qa1x = New-Object System.Drawing.Bitmap(644, 270)
$qg = [System.Drawing.Graphics]::FromImage($qa1x)
$qg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half

# Left panel: concept art crop (showing trees, grass, dirt road, hero & rustic canvas awning!)
$qg.DrawImage($concept1x, (New-Object System.Drawing.Rectangle(0, 0, 320, 270)), (New-Object System.Drawing.Rectangle(180, 90, 320, 270)), [System.Drawing.GraphicsUnit]::Pixel)

# Center divider
$divBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#1E2024"))
$qg.FillRectangle($divBrush, 320, 0, 4, 270)
$divBrush.Dispose()

# Right panel: live 1:1 forest clearing mockup using our newly processed sprites!
$rx0 = 324
$qg.DrawImage($tGrass, $rx0, 0, 160, 160)
$qg.DrawImage($tGrass, $rx0 + 160, 0, 160, 160)
$qg.DrawImage($tGrass, $rx0, 160, 160, 160)
$qg.DrawImage($tGrass, $rx0 + 160, 160, 160, 160)
# Draw dark mossy strip across top edge like forest canopy border
$qg.DrawImage($tMoss, [System.Drawing.Rectangle]::new($rx0, 0, 320, 52), [System.Drawing.Rectangle]::new(0, 0, 160, 52), [System.Drawing.GraphicsUnit]::Pixel)
# Draw small clearing dirt patch under tent & fire
$qg.DrawImage($tDirt, [System.Drawing.Rectangle]::new(($rx0 + 58), 92, 118, 76), [System.Drawing.Rectangle]::new(10, 10, 118, 76), [System.Drawing.GraphicsUnit]::Pixel)

# Layer forest assets cleanly back-to-front
$qg.DrawImage($sOak,      $rx0 - 22, -26)
$qg.DrawImage($sPine,     $rx0 + 230, -34)
$qg.DrawImage($sWoodland, $rx0 + 146, -24)
$qg.DrawImage($sPond,     $rx0 + 132, 138)
$qg.DrawImage($sTent,     $rx0 + 42,  58)
$qg.DrawImage($sSupplies, $rx0 + 16, 120)
$qg.DrawImage($sFire,     $rx0 + 114, 108)
$qg.DrawImage($sHero,     $rx0 + 78,  106)
$qg.DrawImage($sBench,    $rx0 + 36,  168)
$qg.DrawImage($sBoulder,  $rx0 + 258, 114)
$qg.DrawImage($sLog,      $rx0 + 10,  214)
$qg.DrawImage($sStump,    $rx0 + 100, 218)
$qg.DrawImage($sBerry,    $rx0 + 272, 206)
$qg.DrawImage($sFern,     $rx0 + 148, 228)
$qg.DrawImage($sMush,     $rx0 + 228, 236)
$qg.Dispose()

# Upscale 2x nearest-neighbor for crisp visual QA inspection
$qa2x = New-Object System.Drawing.Bitmap(1288, 540)
$qg2 = [System.Drawing.Graphics]::FromImage($qa2x)
$qg2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$qg2.DrawImage($qa1x, 0, 0, 1288, 540)
$qg2.Dispose()

$qaPath = Join-Path $artDir "forest_concept_match_qa.png"
$qa2x.Save($qaPath, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "1:1 Concept Match QA sheet saved: $qaPath"

$concept1x.Dispose(); $qa1x.Dispose(); $qa2x.Dispose()
foreach ($b in @($sTent,$sFire,$sBench,$sSupplies,$sPond,$sBoulder,$sLog,$sStump,$sOak,$sWoodland,$sPine,$sBerry,$sFern,$sMush,$tGrass,$tMoss,$tDirt,$tStones,$sHero)) { $b.Dispose() }
