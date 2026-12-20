Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class SpriteProcessor {
    static bool IsMagentaKey(Color c) {
        int r = c.R, g = c.G, b = c.B;
        int minRB = Math.Min(r, b);
        if (minRB - g >= 58 && r >= 135 && b >= 135) return true;
        if (r >= 200 && b >= 180 && g <= 130) return true;
        return false;
    }

    static bool IsMagentaFringe(Color c) {
        int r = c.R, g = c.G, b = c.B;
        int minRB = Math.Min(r, b);
        return (minRB - g >= 24 && r > g + 22 && b > g + 22);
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
                    if (lum > 95) cleaned[x, y] = false;
                    else cols[x, y] = Color.FromArgb(255, 30, 32, 36);
                }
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
        int cw = maxX - minX + 1;
        int ch = maxY - minY + 1;
        Bitmap outBmp = new Bitmap(cw, ch, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(outBmp)) {
            g.DrawImage(src, new Rectangle(0, 0, cw, ch), new Rectangle(minX, minY, cw, ch), GraphicsUnit.Pixel);
        }
        return outBmp;
    }

    public static Bitmap PixelDownscale(Bitmap src, int targetH, int padX, int padTop, int padBottom) {
        double scale = (double)targetH / src.Height;
        int targetW = Math.Max(1, (int)Math.Round(src.Width * scale));
        int outW = targetW + padX * 2;
        int outH = targetH + padTop + padBottom;
        Bitmap dst = new Bitmap(outW, outH, PixelFormat.Format32bppArgb);

        for (int oy = 0; oy < targetH; oy++) {
            double sy0 = oy / scale;
            double sy1 = (oy + 1) / scale;
            int iy0 = Math.Max(0, (int)Math.Floor(sy0));
            int iy1 = Math.Min(src.Height, Math.Max(iy0 + 1, (int)Math.Ceiling(sy1)));

            for (int ox = 0; ox < targetW; ox++) {
                double sx0 = ox / scale;
                double sx1 = (ox + 1) / scale;
                int ix0 = Math.Max(0, (int)Math.Floor(sx0));
                int ix1 = Math.Min(src.Width, Math.Max(ix0 + 1, (int)Math.Ceiling(sx1)));

                int total = 0;
                int opaqueCount = 0;
                int darkCount = 0;
                List<Color> samples = new List<Color>();

                for (int y = iy0; y < iy1; y++) {
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        Color c = src.GetPixel(x, y);
                        if (c.A > 128) {
                            opaqueCount++;
                            samples.Add(c);
                            double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                            if (lum < 56) darkCount++;
                        }
                    }
                }

                if (opaqueCount * 100 < total * 40 || samples.Count == 0) continue;

                // Preserve crisp 1px dark outlines cleanly without thickening facial features
                int outlineThreshold = targetH <= 64 ? 48 : 38;
                if (darkCount * 100 >= samples.Count * outlineThreshold) {
                    int dr = 0, dg = 0, db = 0, dc = 0;
                    foreach (Color c in samples) {
                        double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                        if (lum < 64) { dr += c.R; dg += c.G; db += c.B; dc++; }
                    }
                    if (dc > 0) {
                        dst.SetPixel(ox + padX, oy + padTop, Color.FromArgb(255, dr / dc, dg / dc, db / dc));
                        continue;
                    }
                }

                samples.Sort((a, b) => {
                    int la = a.R * 299 + a.G * 587 + a.B * 114;
                    int lb = b.R * 299 + b.G * 587 + b.B * 114;
                    return la.CompareTo(lb);
                });
                Color picked = samples[samples.Count / 2];
                if (IsMagentaFringe(picked)) picked = Color.FromArgb(255, 30, 32, 36);
                dst.SetPixel(ox + padX, oy + padTop, Color.FromArgb(255, picked.R, picked.G, picked.B));
            }
        }
        return dst;
    }

    public static Bitmap FitIntoCell(Bitmap cropped, int charH, int cellW, int cellH, int feetY) {
        Bitmap scaled = PixelDownscale(cropped, charH, 0, 0, 0);
        Bitmap cell = new Bitmap(cellW, cellH, PixelFormat.Format32bppArgb);
        int ox = (cellW - scaled.Width) / 2;
        int oy = feetY - scaled.Height + 1;
        for (int y = 0; y < scaled.Height; y++) {
            for (int x = 0; x < scaled.Width; x++) {
                int dx = ox + x, dy = oy + y;
                if (dx >= 0 && dy >= 0 && dx < cellW && dy < cellH) {
                    cell.SetPixel(dx, dy, scaled.GetPixel(x, y));
                }
            }
        }
        scaled.Dispose();
        return cell;
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$outDir = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites"

function ProcessRegion($srcFile, $rx, $ry, $rw, $rh, $targetH, $outName) {
    $src = [System.Drawing.Bitmap]::FromFile($srcFile)
    $rect = New-Object System.Drawing.Rectangle(
        [int]($src.Width * $rx),
        [int]($src.Height * $ry),
        [int]($src.Width * $rw),
        [int]($src.Height * $rh)
    )
    $keyed = [SpriteProcessor]::KeyOutMagenta($src, $rect)
    $cropped = [SpriteProcessor]::TightCrop($keyed)
    $final = [SpriteProcessor]::PixelDownscale($cropped, $targetH, 1, 1, 1)
    $outPath = Join-Path $outDir $outName
    $final.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("Saved {0} ({1}x{2})" -f $outName, $final.Width, $final.Height)
    $src.Dispose(); $keyed.Dispose(); $cropped.Dispose()
    return $final
}

function PolishHeroFace($bmp) {
    # Fix non-integer downscale aliasing on 1-2px focal facial features:
    # make both dot eyes symmetrical 1x2 (#221D20) with clean forehead bangs & cheek contour.
    $skinLit  = [System.Drawing.ColorTranslator]::FromHtml("#F9C792")
    $skinSoft = [System.Drawing.ColorTranslator]::FromHtml("#E6AC7E")
    $eyeInk   = [System.Drawing.ColorTranslator]::FromHtml("#221D20")
    $hairMid  = [System.Drawing.ColorTranslator]::FromHtml("#7A452C")

    $bmp.SetPixel(33, 19, $skinLit)
    $bmp.SetPixel(33, 20, $skinLit)
    $bmp.SetPixel(33, 18, $skinSoft)
    $bmp.SetPixel(34, 18, $skinSoft)
    $bmp.SetPixel(38, 18, $skinSoft)
    $bmp.SetPixel(39, 19, $skinLit)
    $bmp.SetPixel(39, 20, $skinLit)
    $bmp.SetPixel(34, 19, $eyeInk)
    $bmp.SetPixel(34, 20, $eyeInk)
    $bmp.SetPixel(38, 19, $eyeInk)
    $bmp.SetPixel(38, 20, $eyeInk)
    $bmp.SetPixel(31, 19, $hairMid)
    $bmp.SetPixel(32, 19, $skinLit)
    $bmp.SetPixel(32, 20, $skinLit)
    $bmp.SetPixel(32, 21, $skinSoft)
    $bmp.SetPixel(33, 22, $skinLit)
}

function ProcessHeroPose($srcFile, $rx, $ry, $rw, $rh, $charH, $outName, $polishFace = $false) {
    $src = [System.Drawing.Bitmap]::FromFile($srcFile)
    $rect = New-Object System.Drawing.Rectangle(
        [int]($src.Width * $rx),
        [int]($src.Height * $ry),
        [int]($src.Width * $rw),
        [int]($src.Height * $rh)
    )
    $keyed = [SpriteProcessor]::KeyOutMagenta($src, $rect)
    $cropped = [SpriteProcessor]::TightCrop($keyed)
    # 64x64 character cell with feet anchored cleanly at y=58 (for 640x360 logical viewport!)
    $final = [SpriteProcessor]::FitIntoCell($cropped, $charH, 64, 64, 58)
    if ($polishFace) { PolishHeroFace $final }
    $outPath = Join-Path $outDir $outName
    $final.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("Saved {0} ({1}x{2})" -f $outName, $final.Width, $final.Height)
    $src.Dispose(); $keyed.Dispose(); $cropped.Dispose()
    return $final
}

$fCottage  = Join-Path $artDir "raw_cottage_tier1_1797786109295.jpg"
$fWorkshop = Join-Path $artDir "raw_workshop_tier0_1797786185104.jpg"
$fTrees    = Join-Path $artDir "raw_trees_nature_1797786098254.jpg"
$fProps    = Join-Path $artDir "raw_village_props_1797786112232.jpg"
$fHero     = Join-Path $artDir "raw_hero_turnaround_1797786101050.jpg"

# True Concept-Art Resolution (640x360 logical viewport, 48x24 iso tiles, ~50px tall hero in 64x64 cell!)
$sprites = @{}
$sprites["cottage_tier1"]  = ProcessRegion $fCottage  0.00 0.00 1.00 1.00 180 "cottage_tier1.png"
$sprites["workshop_tier0"] = ProcessRegion $fWorkshop 0.00 0.00 1.00 1.00 162 "workshop_tier0.png"
$sprites["tree_oak"]       = ProcessRegion $fTrees    0.00 0.00 0.38 1.00 124 "tree_oak.png"
$sprites["tree_cypress"]   = ProcessRegion $fTrees    0.38 0.00 0.25 1.00  96 "tree_cypress.png"
$sprites["bush"]           = ProcessRegion $fTrees    0.63 0.00 0.37 1.00  36 "bush.png"

$sprites["well"]           = ProcessRegion $fProps    0.00 0.00 0.33 0.52  56 "well.png"
$sprites["handcart"]       = ProcessRegion $fProps    0.33 0.00 0.34 0.52  44 "handcart.png"
$sprites["lantern_post"]   = ProcessRegion $fProps    0.67 0.00 0.33 0.52  58 "lantern_post.png"
$sprites["barrel"]         = ProcessRegion $fProps    0.00 0.52 0.33 0.48  28 "barrel.png"
$sprites["crate"]          = ProcessRegion $fProps    0.33 0.52 0.34 0.48  28 "crate.png"
$sprites["clay_pots"]      = ProcessRegion $fProps    0.67 0.52 0.33 0.48  28 "clay_pots.png"

$sprites["hero_se"]        = ProcessHeroPose $fHero   0.00 0.00 0.50 1.00  50 "hero_se.png" $true
$sprites["hero_ne"]        = ProcessHeroPose $fHero   0.50 0.00 0.50 1.00  50 "hero_ne.png" $false

# Side-by-side comparison of Concept Hero Crop vs New 50px Processed Hero (scaled 3x nearest = 1080p size!)
$conceptCrop = [System.Drawing.Bitmap]::FromFile("C:/Users/tocot/.gemini/antigravity/brain/49698651-fe37-4673-98cd-f9bca33ab6b9/.user_uploaded/media_1797786854967_f71adecb.png")
$cmp = New-Object System.Drawing.Bitmap(460, 220)
$cg = [System.Drawing.Graphics]::FromImage($cmp)
$cg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$cg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$cg.Clear([System.Drawing.ColorTranslator]::FromHtml("#D8CCA4"))
$cg.DrawImage($conceptCrop, 20, 20, 108, 180)
$cg.DrawImage($sprites["hero_se"], 150, 14, 192, 192)
$cg.DrawImage($sprites["hero_ne"], 290, 14, 192, 192)

$cmpPath = Join-Path $artDir "hero_640x360_comparison.png"
$cmp.Save($cmpPath, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Comparison saved: $cmpPath"

$conceptCrop.Dispose(); $cg.Dispose(); $cmp.Dispose()
foreach ($k in $sprites.Keys) { $sprites[$k].Dispose() }
