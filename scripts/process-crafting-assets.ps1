Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class CraftingAssetProcessor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }
    static readonly Color Ink = Hex("#1E2024");

    // Strict Clear-Sky Highland 40 palette (zero purple/magenta so zero halo speckles!)
    static readonly Color[] PALETTE = new Color[] {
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
        Hex("#BD7E26"), Hex("#EAB444"), Hex("#F6D878")
    };

    static Color SnapPalette(Color c) {
        int bestIdx = 0; long bestDist = long.MaxValue;
        int r1 = c.R, g1 = c.G, b1 = c.B;
        for (int i = 0; i < PALETTE.Length; i++) {
            Color p = PALETTE[i];
            long dr = r1 - p.R, dg = g1 - p.G, db = b1 - p.B;
            long rMean = (r1 + p.R) / 2;
            long dist = (((512 + rMean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rMean) * db * db) >> 8);
            if (dist < bestDist) { bestDist = dist; bestIdx = i; }
        }
        Color b = PALETTE[bestIdx];
        return Color.FromArgb(c.A, b.R, b.G, b.B);
    }

    static bool IsMagentaKey(Color c) {
        return (c.R > 155 && c.B > 145 && c.G < 135 && (c.R - c.G) > 52 && (c.B - c.G) > 45);
    }

    static bool IsMagentaHalo(Color c) {
        return (c.R > c.G + 20 && c.B > c.G + 16 && c.R > 95 && c.B > 90);
    }

    static Bitmap ExtractCellCropped(Bitmap sheet, int cols, int rows, int col, int row, bool stripSoftPinkSteam) {
        int cw = sheet.Width / cols;
        int ch = sheet.Height / rows;
        int x0 = col * cw;
        int y0 = row * ch;
        int w = (col == cols - 1) ? (sheet.Width - x0) : cw;
        int h = (row == rows - 1) ? (sheet.Height - y0) : ch;

        bool[,] bg = new bool[w, h];
        Queue<int> q = new Queue<int>();
        Action<int, int> tryEnqueue = (x, y) => {
            if (x < 0 || y < 0 || x >= w || y >= h || bg[x, y]) return;
            Color c = sheet.GetPixel(x0 + x, y0 + y);
            bool isKey = IsMagentaKey(c) || (stripSoftPinkSteam && c.R > 180 && c.B > 170 && c.B > c.G + 12);
            if (isKey) {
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

        // Remove interior magenta pockets (e.g. under workbench shelf & backpack straps!)
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (!bg[x, y] && IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y)))
                    bg[x, y] = true;

        // 2-pass halo cleanup
        for (int pass = 0; pass < 2; pass++) {
            bool[,] bg2 = (bool[,])bg.Clone();
            for (int y = 1; y < h - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    if (bg[x, y]) continue;
                    bool touchesBg = bg[x - 1, y] || bg[x + 1, y] || bg[x, y - 1] || bg[x, y + 1];
                    if (touchesBg && IsMagentaHalo(sheet.GetPixel(x0 + x, y0 + y)))
                        bg2[x, y] = true;
                }
            }
            bg = bg2;
        }

        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (!bg[x, y]) {
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (x > maxX) maxX = x;
                    if (y > maxY) maxY = y;
                }
        if (maxX < minX || maxY < minY) return new Bitmap(1, 1, PixelFormat.Format32bppArgb);

        int rw = maxX - minX + 1, rh = maxY - minY + 1;
        Bitmap crop = new Bitmap(rw, rh, PixelFormat.Format32bppArgb);
        for (int y = 0; y < rh; y++)
            for (int x = 0; x < rw; x++)
                if (!bg[minX + x, minY + y])
                    crop.SetPixel(x, y, sheet.GetPixel(x0 + minX + x, y0 + minY + y));
        return crop;
    }

    static Bitmap DownscaleQuantize(Bitmap src, int targetW, int targetH) {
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
                        if (c.A > 128 && !IsMagentaHalo(c)) {
                            samples.Add(c);
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 62) dark++;
                        }
                    }
                }
                if (samples.Count == 0 || samples.Count * 100 < total * 34) continue;
                if (dark * 100 >= samples.Count * 36) {
                    dst.SetPixel(ox, oy, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox, oy, SnapPalette(samples[samples.Count / 2]));
            }
        }
        return dst;
    }

    public static Bitmap ExtractFitHeight(Bitmap sheet, int cols, int rows, int col, int row, int targetH) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row, false)) {
            int targetW = Math.Max(1, (int)Math.Round((double)crop.Width * targetH / Math.Max(1, crop.Height)));
            return DownscaleQuantize(crop, targetW, targetH);
        }
    }

    public static Bitmap ExtractIcon24(Bitmap sheet, int cols, int rows, int col, int row, bool stripSoftPinkSteam) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row, stripSoftPinkSteam)) {
            int maxDim = 22;
            double scale = Math.Min((double)maxDim / Math.Max(1, crop.Width), (double)maxDim / Math.Max(1, crop.Height));
            int tw = Math.Max(1, (int)Math.Round(crop.Width * scale));
            int th = Math.Max(1, (int)Math.Round(crop.Height * scale));
            using (Bitmap small = DownscaleQuantize(crop, tw, th)) {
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

$worldSheet = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "crafting_world_sheet_1797883732598.jpg"))
$iconsSheet = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "crafting_icons_sheet_1797883730490.jpg"))

# 1. World Sprites (Wooden Storage Chest & Craftsman's Workbench)
$chest = [CraftingAssetProcessor]::ExtractFitHeight($worldSheet, 2, 1, 0, 0, 32)
$chest.Save((Join-Path $sprOut "storage_chest.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved storage_chest.png ({0}x{1})" -f $chest.Width, $chest.Height)

$bench = [CraftingAssetProcessor]::ExtractFitHeight($worldSheet, 2, 1, 1, 0, 54)
$bench.Save((Join-Path $sprOut "workbench.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved workbench.png ({0}x{1})" -f $bench.Width, $bench.Height)

# 2. 8 RPG Inventory Icons (24x24)
$iconSpecs = @(
    @("icon_iron_ingot.png",    0, 0, $false),
    @("icon_storage_chest.png", 1, 0, $false),
    @("icon_iron_hammer.png",   2, 0, $false),
    @("icon_iron_axe.png",      3, 0, $false),
    @("icon_steel_pickaxe.png", 0, 1, $false),
    @("icon_pack_satchel.png",  1, 1, $false),
    @("icon_root_stew.png",     2, 1, $true),
    @("icon_berry_tart.png",    3, 1, $false)
)
$iconBitmaps = @()
foreach ($spec in $iconSpecs) {
    $ico = [CraftingAssetProcessor]::ExtractIcon24($iconsSheet, 4, 2, $spec[1], $spec[2], $spec[3])
    $ico.Save((Join-Path $icoOut $spec[0]), [System.Drawing.Imaging.ImageFormat]::Png)
    $iconBitmaps += $ico
}
Write-Host "Saved 8 RPG crafting icons!"

# 3. Mandatory 1:1 Side-by-Side Concept Match QA Sheet
$tGrass = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\terrain\forest_grass.png"))
$sHero  = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\hero_se.png"))
$sBench = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\camp_bench.png"))
$iAxe   = [System.Drawing.Bitmap]::FromFile((Join-Path $icoOut "icon_axe.png"))
$iHam   = [System.Drawing.Bitmap]::FromFile((Join-Path $icoOut "icon_hammer.png"))

$qa1x = New-Object System.Drawing.Bitmap(310, 140)
$qg = [System.Drawing.Graphics]::FromImage($qa1x)
$qg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg.DrawImage($tGrass, 0, 0, 160, 160)
$qg.DrawImage($tGrass, 160, 0, 160, 160)

$qg.DrawImage($sHero,  12, 22)
$qg.DrawImage($sBench, 74, 34)
$qg.DrawImage($chest, 158, 44)
$qg.DrawImage($bench, 212, 24)

$barBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 30, 32, 36))
$qg.FillRectangle($barBrush, 8, 94, 294, 38)
$barBrush.Dispose()
$qg.DrawImage($iAxe, 14, 101)
$qg.DrawImage($iHam, 42, 101)
for ($i = 0; $i -lt $iconBitmaps.Count; $i++) {
    $qg.DrawImage($iconBitmaps[$i], 72 + $i * 28, 101)
}
$qg.Dispose()

$qa3x = New-Object System.Drawing.Bitmap(($qa1x.Width * 3), ($qa1x.Height * 3))
$qg3 = [System.Drawing.Graphics]::FromImage($qa3x)
$qg3.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg3.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$qg3.DrawImage($qa1x, 0, 0, $qa3x.Width, $qa3x.Height)
$qg3.Dispose()
$qa3x.Save((Join-Path $artDir "crafting_assets_qa.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Saved crafting_assets_qa.png"

foreach ($b in @($worldSheet, $iconsSheet, $chest, $bench, $tGrass, $sHero, $sBench, $iAxe, $iHam, $qa1x, $qa3x)) { $b.Dispose() }
foreach ($b in $iconBitmaps) { $b.Dispose() }
