Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class LakesStoneFortProcessor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }
    static readonly Color Ink = Hex("#1E2024");

    // Strict Clear-Sky Highland 40 palette (zero magenta/purple so zero halo speckles!)
    static readonly Color[] PALETTE = new Color[] {
        Hex("#1E2024"), Hex("#34363C"), Hex("#585856"), Hex("#F5F2E0"),
        Hex("#325432"), Hex("#4E7B3C"), Hex("#72A44C"), Hex("#98C462"), Hex("#B0D676"),
        Hex("#1E322C"), Hex("#2E4E38"), Hex("#446E3C"), Hex("#669448"),
        Hex("#3D2A22"), Hex("#503B2E"), Hex("#6E4E38"), Hex("#7E644C"), Hex("#9A7554"), Hex("#B4A078"), Hex("#D8CCA4"),
        Hex("#4A4D50"), Hex("#6E706C"), Hex("#9E9C8E"), Hex("#CFCBB6"), Hex("#ECEAD8"),
        Hex("#542826"), Hex("#843E34"), Hex("#B45E4A"), Hex("#D6886E"), Hex("#F0C49E"),
        Hex("#3A2522"), Hex("#5C3C32"), Hex("#6E4730"), Hex("#805744"), Hex("#9A6B46"), Hex("#A87B5E"), Hex("#C09266"),
        Hex("#2E5664"), Hex("#3D7583"), Hex("#528C94"), Hex("#92C8C8"),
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

    static Bitmap ExtractCellCropped(Bitmap sheet, int cols, int rows, int col, int row) {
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

        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (!bg[x, y] && IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y)))
                    bg[x, y] = true;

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

    static Bitmap DownscaleQuantize(Bitmap src, int targetW, int targetH, bool opaqueTile) {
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
                        if (opaqueTile || (c.A > 128 && !IsMagentaHalo(c))) {
                            if (!IsMagentaHalo(c)) {
                                samples.Add(Color.FromArgb(255, c.R, c.G, c.B));
                                if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 58) dark++;
                            }
                        }
                    }
                }
                if (samples.Count == 0 || (!opaqueTile && samples.Count * 100 < total * 34)) continue;
                if (!opaqueTile && dark * 100 >= samples.Count * 36) {
                    dst.SetPixel(ox, oy, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox, oy, SnapPalette(samples[samples.Count / 2]));
            }
        }
        return dst;
    }

    public static Bitmap ExtractTerrainSwatch(Bitmap sheet, int cols, int rows, int col, int row, int targetSize) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row)) {
            // Trim 4% inset from each edge so zero magenta fringe survives on tileable terrain swatches
            int insetX = Math.Max(2, (int)(crop.Width * 0.04));
            int insetY = Math.Max(2, (int)(crop.Height * 0.04));
            int iw = Math.Max(4, crop.Width - insetX * 2);
            int ih = Math.Max(4, crop.Height - insetY * 2);
            using (Bitmap inner = new Bitmap(iw, ih, PixelFormat.Format32bppArgb)) {
                for (int y = 0; y < ih; y++)
                    for (int x = 0; x < iw; x++)
                        inner.SetPixel(x, y, crop.GetPixel(insetX + x, insetY + y));
                return DownscaleQuantize(inner, targetSize, targetSize, true);
            }
        }
    }

    public static Bitmap ExtractFitHeight(Bitmap sheet, int cols, int rows, int col, int row, int targetH) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row)) {
            int targetW = Math.Max(1, (int)Math.Round((double)crop.Width * targetH / Math.Max(1, crop.Height)));
            return DownscaleQuantize(crop, targetW, targetH, false);
        }
    }

    public static Bitmap ExtractFitWidth(Bitmap sheet, int cols, int rows, int col, int row, int targetW) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row)) {
            int targetH = Math.Max(1, (int)Math.Round((double)crop.Height * targetW / Math.Max(1, crop.Width)));
            return DownscaleQuantize(crop, targetW, targetH, false);
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$sprOut = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites"
$terOut = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\terrain"

# 1. Seamless Water & Shore Terrain Swatches + Cattails & Lily Pads
$waterSheet = [System.Drawing.Bitmap]::new("$artDir\water_and_shore_sheet_1798244437523.jpg")
$waterTile = [LakesStoneFortProcessor]::ExtractTerrainSwatch($waterSheet, 2, 2, 0, 0, 96)
$waterTile.Save("$terOut\forest_water.png", [System.Drawing.Imaging.ImageFormat]::Png)
$shoreTile = [LakesStoneFortProcessor]::ExtractTerrainSwatch($waterSheet, 2, 2, 1, 0, 96)
$shoreTile.Save("$terOut\forest_water_shore.png", [System.Drawing.Imaging.ImageFormat]::Png)
$cattails = [LakesStoneFortProcessor]::ExtractFitHeight($waterSheet, 2, 2, 0, 1, 30)
$cattails.Save("$sprOut\pond_cattails.png", [System.Drawing.Imaging.ImageFormat]::Png)
$lilyPads = [LakesStoneFortProcessor]::ExtractFitWidth($waterSheet, 2, 2, 1, 1, 28)
$lilyPads.Save("$sprOut\pond_lily_pads.png", [System.Drawing.Imaging.ImageFormat]::Png)

# 2. Stone Fortress Wall & Twin-Towered Gatehouses (Closed & Open)
$stoneSheet = [System.Drawing.Bitmap]::new("$artDir\stone_fortress_structures_sheet_1798244436570.jpg")
$stoneWall = [LakesStoneFortProcessor]::ExtractFitWidth($stoneSheet, 3, 1, 0, 0, 92)
$stoneWall.Save("$sprOut\stone_fort_wall.png", [System.Drawing.Imaging.ImageFormat]::Png)
$stoneGateClosed = [LakesStoneFortProcessor]::ExtractFitWidth($stoneSheet, 3, 1, 1, 0, 134)
$stoneGateClosed.Save("$sprOut\stone_gate_closed.png", [System.Drawing.Imaging.ImageFormat]::Png)
$stoneGateOpen = [LakesStoneFortProcessor]::ExtractFitWidth($stoneSheet, 3, 1, 2, 0, 134)
$stoneGateOpen.Save("$sprOut\stone_gate_open.png", [System.Drawing.Imaging.ImageFormat]::Png)

# 3. Elite Stone Fortress Enemies (Bandit Heavy Knight & Bandit Crossbowman SE/NE)
$enemySheet = [System.Drawing.Bitmap]::new("$artDir\elite_bandit_enemies_sheet_1798244457676.jpg")
$knightSE = [LakesStoneFortProcessor]::ExtractFitHeight($enemySheet, 2, 2, 0, 0, 58)
$knightSE.Save("$sprOut\enemy_bandit_knight_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$knightNE = [LakesStoneFortProcessor]::ExtractFitHeight($enemySheet, 2, 2, 1, 0, 58)
$knightNE.Save("$sprOut\enemy_bandit_knight_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)
$xbowSE = [LakesStoneFortProcessor]::ExtractFitHeight($enemySheet, 2, 2, 0, 1, 50)
$xbowSE.Save("$sprOut\enemy_crossbow_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$xbowNE = [LakesStoneFortProcessor]::ExtractFitHeight($enemySheet, 2, 2, 1, 1, 50)
$xbowNE.Save("$sprOut\enemy_crossbow_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)

# 4. Mandatory 1:1 Side-by-Side Concept Match QA Sheet against palette_h2_clear_highland.jpg
$refImg = [System.Drawing.Bitmap]::new("c:\Users\tocot\Documents\Projects\FarmingVillage\docs\concept-art\palettes\palette_h2_clear_highland.jpg")
$qa = [System.Drawing.Bitmap]::new(1160, 620)
$g = [System.Drawing.Graphics]::FromImage($qa)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$g.Clear([System.Drawing.ColorTranslator]::FromHtml("#4E7B3C"))

# Left reference crop
$g.DrawImage($refImg, [System.Drawing.Rectangle]::new(16, 16, 440, 588))

# Draw processed assets at crisp 2x integer scale on right meadow backdrop
$items = @(
    @{ bmp = $waterTile; x = 480; y = 26; s = 1 },
    @{ bmp = $shoreTile; x = 590; y = 26; s = 1 },
    @{ bmp = $cattails; x = 708; y = 50; s = 2 },
    @{ bmp = $lilyPads; x = 776; y = 70; s = 2 },
    @{ bmp = $knightSE; x = 860; y = 26; s = 2 },
    @{ bmp = $knightNE; x = 970; y = 26; s = 2 },
    @{ bmp = $xbowSE; x = 860; y = 160; s = 2 },
    @{ bmp = $xbowNE; x = 970; y = 160; s = 2 },
    @{ bmp = $stoneWall; x = 480; y = 180; s = 2 },
    @{ bmp = $stoneGateClosed; x = 480; y = 365; s = 2 },
    @{ bmp = $stoneGateOpen; x = 780; y = 365; s = 2 }
)
foreach ($it in $items) {
    $b = $it.bmp
    $g.DrawImage($b, [System.Drawing.Rectangle]::new($it.x, $it.y, $b.Width * $it.s, $b.Height * $it.s))
}

$qa.Save("$artDir\lakes_and_stone_fort_assets_qa.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $qa.Dispose(); $refImg.Dispose()
$waterSheet.Dispose(); $stoneSheet.Dispose(); $enemySheet.Dispose()

Write-Output "waterTile: $($waterTile.Width)x$($waterTile.Height)"
Write-Output "shoreTile: $($shoreTile.Width)x$($shoreTile.Height)"
Write-Output "cattails: $($cattails.Width)x$($cattails.Height)"
Write-Output "lilyPads: $($lilyPads.Width)x$($lilyPads.Height)"
Write-Output "stoneWall: $($stoneWall.Width)x$($stoneWall.Height)"
Write-Output "stoneGateClosed: $($stoneGateClosed.Width)x$($stoneGateClosed.Height)"
Write-Output "stoneGateOpen: $($stoneGateOpen.Width)x$($stoneGateOpen.Height)"
Write-Output "knightSE: $($knightSE.Width)x$($knightSE.Height), knightNE: $($knightNE.Width)x$($knightNE.Height)"
Write-Output "xbowSE: $($xbowSE.Width)x$($xbowSE.Height), xbowNE: $($xbowNE.Width)x$($xbowNE.Height)"
