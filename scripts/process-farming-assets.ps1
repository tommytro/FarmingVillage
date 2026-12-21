Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class FarmingAssetProcessor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }
    static readonly Color Ink = Hex("#1E2024");

    // Clear-Sky Highland 40 base palette (ZERO purple/plum so non-turnip sprites never pick up magenta halo speckles!)
    static readonly Color[] BASE_PALETTE = new Color[] {
        Hex("#1E2024"), Hex("#34363C"), Hex("#585856"), Hex("#F5F2E0"),
        Hex("#325432"), Hex("#4E7B3C"), Hex("#72A44C"), Hex("#98C462"), Hex("#B0D676"),
        Hex("#1E322C"), Hex("#2E4E38"), Hex("#446E3C"), Hex("#669448"),
        Hex("#3D2A22"), Hex("#503B2E"), Hex("#6E4E38"), Hex("#7E644C"), Hex("#9A7554"), Hex("#B4A078"), Hex("#D8CCA4"),
        Hex("#4A4D50"), Hex("#6E706C"), Hex("#9E9C8E"), Hex("#CFCBB6"), Hex("#ECEAD8"),
        Hex("#542826"), Hex("#843E34"), Hex("#B45E4A"), Hex("#D6886E"),
        Hex("#C86428"), Hex("#DE7C34"), Hex("#EE9A48"),
        Hex("#3A2522"), Hex("#5C3C32"), Hex("#6E4730"), Hex("#805744"), Hex("#9A6B46"), Hex("#A87B5E"), Hex("#C09266"),
        Hex("#2E5664"), Hex("#528C94"), Hex("#92C8C8"),
        Hex("#2A4C72"), Hex("#4678A8"),
        Hex("#842C2C"), Hex("#C24A44"),
        Hex("#BD7E26"), Hex("#EAB444"), Hex("#F6D878"),
        Hex("#486E34"), Hex("#749C4C")
    };

    // Extended palette ONLY for Turnip sprites/icons (adds muted Highland plum turnip crown!)
    static readonly Color[] TURNIP_PALETTE = new Color[] {
        Hex("#1E2024"), Hex("#34363C"), Hex("#585856"), Hex("#F5F2E0"),
        Hex("#325432"), Hex("#4E7B3C"), Hex("#72A44C"), Hex("#98C462"), Hex("#B0D676"),
        Hex("#1E322C"), Hex("#2E4E38"), Hex("#446E3C"), Hex("#669448"),
        Hex("#3D2A22"), Hex("#503B2E"), Hex("#6E4E38"), Hex("#7E644C"), Hex("#9A7554"), Hex("#B4A078"), Hex("#D8CCA4"),
        Hex("#4A4D50"), Hex("#6E706C"), Hex("#9E9C8E"), Hex("#CFCBB6"), Hex("#ECEAD8"),
        Hex("#542826"), Hex("#843E34"), Hex("#B45E4A"), Hex("#D6886E"),
        Hex("#3A2522"), Hex("#5C3C32"), Hex("#6E4730"), Hex("#805744"), Hex("#9A6B46"), Hex("#A87B5E"), Hex("#C09266"),
        Hex("#7E5476"), Hex("#A87CA0"), Hex("#CCA8C0"),
        Hex("#BD7E26"), Hex("#EAB444"), Hex("#F6D878"),
        Hex("#486E34"), Hex("#749C4C")
    };

    static Color SnapPalette(Color c, bool allowPlum) {
        Color[] pal = allowPlum ? TURNIP_PALETTE : BASE_PALETTE;
        int bestIdx = 0; long bestDist = long.MaxValue;
        int r1 = c.R, g1 = c.G, b1 = c.B;
        for (int i = 0; i < pal.Length; i++) {
            Color p = pal[i];
            long dr = r1 - p.R, dg = g1 - p.G, db = b1 - p.B;
            long rMean = (r1 + p.R) / 2;
            long dist = (((512 + rMean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rMean) * db * db) >> 8);
            if (dist < bestDist) { bestDist = dist; bestIdx = i; }
        }
        Color b = pal[bestIdx];
        return Color.FromArgb(c.A, b.R, b.G, b.B);
    }

    static bool IsMagentaKey(Color c) {
        return (c.R > 155 && c.B > 145 && c.G < 128 && (c.R - c.G) > 65 && (c.B - c.G) > 55);
    }

    static bool IsMagentaHalo(Color c, bool allowPlum) {
        int thresh = allowPlum ? 42 : 22;
        return (c.R > c.G + thresh && c.B > c.G + thresh - 4 && c.R > 95 && c.B > 90);
    }

    static Bitmap ExtractCellCropped(Bitmap sheet, int cols, int rows, int col, int row, bool allowPlum) {
        int cw = sheet.Width / cols;
        int ch = sheet.Height / rows;
        int x0 = col * cw;
        int y0 = row * ch;
        int w = (col == cols - 1) ? (sheet.Width - x0) : cw;
        int h = (row == rows - 1) ? (sheet.Height - y0) : ch;

        // 1. Border flood-fill to mark true exterior magenta background
        bool[,] bg = new bool[w, h];
        Queue<int> q = new Queue<int>();
        Action<int, int> tryEnqueue = (x, y) => {
            if (x < 0 || y < 0 || x >= w || y >= h || bg[x, y]) return;
            Color c = sheet.GetPixel(x0 + x, y0 + y);
            if (IsMagentaKey(c)) {
                bg[x, y] = true;
                q.Enqueue(y * w + x);
            }
        };
        for (int x = 0; x < w; x++) { tryEnqueue(x, 0); tryEnqueue(x, h - 1); }
        for (int y = 0; y < h; y++) { tryEnqueue(0, y); tryEnqueue(w - 1, y); }

        while (q.Count > 0) {
            int idx = q.Dequeue();
            int cx = idx % w, cy = idx / w;
            tryEnqueue(cx - 1, cy); tryEnqueue(cx + 1, cy);
            tryEnqueue(cx, cy - 1); tryEnqueue(cx, cy + 1);
        }

        // Also remove any enclosed interior magenta pockets (e.g. inside watering can handle!)
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (!bg[x, y] && IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y))) {
                    bg[x, y] = true;
                }
            }
        }

        // Clean 2-pass magenta JPEG halo adjacent to bg
        for (int pass = 0; pass < 2; pass++) {
            bool[,] bg2 = (bool[,])bg.Clone();
            for (int y = 1; y < h - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    if (bg[x, y]) continue;
                    bool touchesBg = bg[x - 1, y] || bg[x + 1, y] || bg[x, y - 1] || bg[x, y + 1];
                    if (touchesBg && IsMagentaHalo(sheet.GetPixel(x0 + x, y0 + y), allowPlum)) {
                        bg2[x, y] = true;
                    }
                }
            }
            bg = bg2;
        }

        // Bounding box of opaque pixels
        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (!bg[x, y]) {
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (x > maxX) maxX = x;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < minX || maxY < minY) return new Bitmap(1, 1, PixelFormat.Format32bppArgb);

        int rw = maxX - minX + 1;
        int rh = maxY - minY + 1;
        Bitmap crop = new Bitmap(rw, rh, PixelFormat.Format32bppArgb);
        for (int y = 0; y < rh; y++) {
            for (int x = 0; x < rw; x++) {
                if (!bg[minX + x, minY + y]) {
                    crop.SetPixel(x, y, sheet.GetPixel(x0 + minX + x, y0 + minY + y));
                }
            }
        }
        return crop;
    }

    static Bitmap DownscaleQuantize(Bitmap src, int targetW, int targetH, bool preserveOutline, bool allowPlum) {
        Bitmap dst = new Bitmap(targetW, targetH, PixelFormat.Format32bppArgb);
        double sx = (double)src.Width / targetW;
        double sy = (double)src.Height / targetH;
        for (int oy = 0; oy < targetH; oy++) {
            int iy0 = Math.Max(0, (int)Math.Floor(oy * sy));
            int iy1 = Math.Min(src.Height, Math.Max(iy0 + 1, (int)Math.Ceiling((oy + 1) * sy)));
            for (int ox = 0; ox < targetW; ox++) {
                int ix0 = Math.Max(0, (int)Math.Floor(ox * sx));
                int ix1 = Math.Min(src.Width, Math.Max(ix0 + 1, (int)Math.Ceiling((ox + 1) * sx)));
                int total = 0, dark = 0;
                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++) {
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        Color c = src.GetPixel(x, y);
                        if (c.A > 128) {
                            if (!allowPlum && IsMagentaHalo(c, false)) continue;
                            samples.Add(c);
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 62) dark++;
                        }
                    }
                }
                if (samples.Count == 0 || samples.Count * 100 < total * 34) continue;
                if (preserveOutline && dark * 100 >= samples.Count * 36) {
                    dst.SetPixel(ox, oy, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox, oy, SnapPalette(samples[samples.Count / 2], allowPlum));
            }
        }
        return dst;
    }

    public static Bitmap ExtractFitHeight(Bitmap sheet, int cols, int rows, int col, int row, int targetH, bool preserveOutline, bool allowPlum) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row, allowPlum)) {
            int targetW = Math.Max(1, (int)Math.Round((double)crop.Width * targetH / Math.Max(1, crop.Height)));
            return DownscaleQuantize(crop, targetW, targetH, preserveOutline, allowPlum);
        }
    }

    public static Bitmap ExtractExactSize(Bitmap sheet, int cols, int rows, int col, int row, int targetW, int targetH, bool preserveOutline, bool allowPlum) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row, allowPlum)) {
            return DownscaleQuantize(crop, targetW, targetH, preserveOutline, allowPlum);
        }
    }

    public static Bitmap ExtractIcon24(Bitmap sheet, int cols, int rows, int col, int row, bool allowPlum) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row, allowPlum)) {
            int maxDim = 22;
            double scale = Math.Min((double)maxDim / Math.Max(1, crop.Width), (double)maxDim / Math.Max(1, crop.Height));
            int tw = Math.Max(1, (int)Math.Round(crop.Width * scale));
            int th = Math.Max(1, (int)Math.Round(crop.Height * scale));
            using (Bitmap small = DownscaleQuantize(crop, tw, th, true, allowPlum)) {
                Bitmap icon = new Bitmap(24, 24, PixelFormat.Format32bppArgb);
                int ox = (24 - tw) / 2;
                int oy = (24 - th) / 2;
                for (int y = 0; y < th; y++)
                    for (int x = 0; x < tw; x++) {
                        Color c = small.GetPixel(x, y);
                        if (c.A > 128) icon.SetPixel(ox + x, oy + y, c);
                    }
                return icon;
            }
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$root   = "c:\Users\tocot\Documents\Projects\FarmingVillage"
$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$sprOut = Join-Path $root "public\assets\sprites"
$icoOut = Join-Path $root "public\assets\icons"

$worldSheet = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "farming_world_sheet_1797882291950.jpg"))
$iconsSheet = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "farming_icons_sheet_1797882631884.jpg"))

# 1. Exact 48x24 isometric tilled soil beds (dry & wet)
$soilDry = [FarmingAssetProcessor]::ExtractExactSize($worldSheet, 4, 4, 0, 0, 48, 24, $true, $false)
$soilDry.Save((Join-Path $sprOut "soil_dry.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$soilWet = [FarmingAssetProcessor]::ExtractExactSize($worldSheet, 4, 4, 1, 0, 48, 24, $true, $false)
$soilWet.Save((Join-Path $sprOut "soil_wet.png"), [System.Drawing.Imaging.ImageFormat]::Png)

# 2. Shared seeded stage (Stage 0)
$cropSeeded = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 2, 0, 14, $true, $false)
$cropSeeded.Save((Join-Path $sprOut "crop_seeded.png"), [System.Drawing.Imaging.ImageFormat]::Png)

# 3. Highland Turnip (Stages 1..3 + pickup — plum enabled!)
$turnip1 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 0, 1, 20, $true, $false)
$turnip2 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 1, 1, 26, $true, $true)
$turnip3 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 2, 1, 31, $true, $true)
$pickTurnip = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 3, 1, 18, $true, $true)
$turnip1.Save((Join-Path $sprOut "crop_turnip_1.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$turnip2.Save((Join-Path $sprOut "crop_turnip_2.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$turnip3.Save((Join-Path $sprOut "crop_turnip_3.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$pickTurnip.Save((Join-Path $sprOut "pickup_turnip.png"), [System.Drawing.Imaging.ImageFormat]::Png)

# 4. Golden Wheat (Stages 1..3 + pickup — zero plum!)
$wheat1 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 0, 2, 24, $true, $false)
$wheat2 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 1, 2, 32, $true, $false)
$wheat3 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 2, 2, 38, $true, $false)
$pickWheat = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 3, 2, 18, $true, $false)
$wheat1.Save((Join-Path $sprOut "crop_wheat_1.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$wheat2.Save((Join-Path $sprOut "crop_wheat_2.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$wheat3.Save((Join-Path $sprOut "crop_wheat_3.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$pickWheat.Save((Join-Path $sprOut "pickup_wheat.png"), [System.Drawing.Imaging.ImageFormat]::Png)

# 5. Wild Carrot (Stages 1..3 + pickup — zero plum!)
$carrot1 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 0, 3, 20, $true, $false)
$carrot2 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 1, 3, 26, $true, $false)
$carrot3 = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 2, 3, 30, $true, $false)
$pickCarrot = [FarmingAssetProcessor]::ExtractFitHeight($worldSheet, 4, 4, 3, 3, 18, $true, $false)
$carrot1.Save((Join-Path $sprOut "crop_carrot_1.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$carrot2.Save((Join-Path $sprOut "crop_carrot_2.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$carrot3.Save((Join-Path $sprOut "crop_carrot_3.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$pickCarrot.Save((Join-Path $sprOut "pickup_carrot.png"), [System.Drawing.Imaging.ImageFormat]::Png)

# 6. 8 RPG Inventory Icons (24x24)
$iconSpecs = @(
    @("icon_hoe.png",          0, 0, $false),
    @("icon_watering_can.png", 1, 0, $false),
    @("icon_turnip_seed.png",  2, 0, $true),
    @("icon_wheat_seed.png",   3, 0, $false),
    @("icon_carrot_seed.png",  0, 1, $false),
    @("icon_turnip.png",       1, 1, $true),
    @("icon_wheat.png",        2, 1, $false),
    @("icon_carrot.png",       3, 1, $false)
)
$iconBitmaps = @()
foreach ($spec in $iconSpecs) {
    $ico = [FarmingAssetProcessor]::ExtractIcon24($iconsSheet, 4, 2, $spec[1], $spec[2], $spec[3])
    $ico.Save((Join-Path $icoOut $spec[0]), [System.Drawing.Imaging.ImageFormat]::Png)
    $iconBitmaps += $ico
}

Write-Host "Saved 15 world farming sprites and 8 RPG farming icons!"

# 7. Mandatory 1:1 Side-by-Side Concept Match QA Sheet (3x integer scaled for crisp visual inspection)
$tGrass = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\terrain\forest_grass.png"))
$sHero  = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\hero_se.png"))
$iAxe   = [System.Drawing.Bitmap]::FromFile((Join-Path $icoOut "icon_axe.png"))

$qa1x = New-Object System.Drawing.Bitmap(330, 180)
$qg = [System.Drawing.Graphics]::FromImage($qa1x)
$qg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg.DrawImage($tGrass, 0, 0, 160, 160)
$qg.DrawImage($tGrass, 160, 0, 160, 160)
$qg.DrawImage($tGrass, 320, 0, 160, 160)
$qg.DrawImage($tGrass, 0, 160, 160, 160)
$qg.DrawImage($tGrass, 160, 160, 160, 160)

# Draw hero on left for exact scale reference
$qg.DrawImage($sHero, 6, 48)

# Row A: Dry soil + Wet soil + Turnip stages (0..3)
$qg.DrawImage($soilDry, 68, 30)
$qg.DrawImage($soilWet, 120, 30)
$qg.DrawImage($cropSeeded, 120 + [int]((48 - $cropSeeded.Width)/2), 30 + 14 - $cropSeeded.Height)
$qg.DrawImage($soilWet, 172, 30)
$qg.DrawImage($turnip1, 172 + [int]((48 - $turnip1.Width)/2), 30 + 16 - $turnip1.Height)
$qg.DrawImage($soilWet, 224, 30)
$qg.DrawImage($turnip2, 224 + [int]((48 - $turnip2.Width)/2), 30 + 16 - $turnip2.Height)
$qg.DrawImage($soilWet, 276, 30)
$qg.DrawImage($turnip3, 276 + [int]((48 - $turnip3.Width)/2), 30 + 16 - $turnip3.Height)

# Row B: Wheat stages (1..3) + Carrot stages (1..3)
$qg.DrawImage($soilWet, 68, 86)
$qg.DrawImage($wheat1, 68 + [int]((48 - $wheat1.Width)/2), 86 + 16 - $wheat1.Height)
$qg.DrawImage($soilWet, 120, 86)
$qg.DrawImage($wheat2, 120 + [int]((48 - $wheat2.Width)/2), 86 + 16 - $wheat2.Height)
$qg.DrawImage($soilWet, 172, 86)
$qg.DrawImage($wheat3, 172 + [int]((48 - $wheat3.Width)/2), 86 + 16 - $wheat3.Height)

$qg.DrawImage($soilWet, 224, 86)
$qg.DrawImage($carrot2, 224 + [int]((48 - $carrot2.Width)/2), 86 + 16 - $carrot2.Height)
$qg.DrawImage($soilWet, 276, 86)
$qg.DrawImage($carrot3, 276 + [int]((48 - $carrot3.Width)/2), 86 + 16 - $carrot3.Height)

# Bottom strip: Dark HUD bar preview with approved icon_axe + all 8 new RPG icons + 3 pickups
$barBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 30, 32, 36))
$qg.FillRectangle($barBrush, 8, 134, 314, 38)
$barBrush.Dispose()
$qg.DrawImage($iAxe, 14, 141)
for ($i = 0; $i -lt $iconBitmaps.Count; $i++) {
    $qg.DrawImage($iconBitmaps[$i], 42 + $i * 28, 141)
}
$qg.DrawImage($pickTurnip, 268, 144)
$qg.DrawImage($pickWheat,  288, 144)
$qg.DrawImage($pickCarrot, 306, 144)
$qg.Dispose()

$qa3x = New-Object System.Drawing.Bitmap(($qa1x.Width * 3), ($qa1x.Height * 3))
$qg3 = [System.Drawing.Graphics]::FromImage($qa3x)
$qg3.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg3.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$qg3.DrawImage($qa1x, 0, 0, $qa3x.Width, $qa3x.Height)
$qg3.Dispose()
$qa3x.Save((Join-Path $artDir "farming_assets_qa.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Saved farming_assets_qa.png"

foreach ($b in @($worldSheet, $iconsSheet, $soilDry, $soilWet, $cropSeeded, $turnip1, $turnip2, $turnip3, $pickTurnip, $wheat1, $wheat2, $wheat3, $pickWheat, $carrot1, $carrot2, $carrot3, $pickCarrot, $tGrass, $sHero, $iAxe, $qa1x, $qa3x)) { $b.Dispose() }
foreach ($b in $iconBitmaps) { $b.Dispose() }
