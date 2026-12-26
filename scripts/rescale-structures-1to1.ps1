Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class StructureScale1to1Processor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }
    static readonly Color Ink = Hex("#1E2024");

    // Strict Clear-Sky Highland 40 Master Palette (zero magenta/purple!)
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

    static Bitmap ExtractRectCropped(Bitmap sheet, Rectangle rect) {
        int w = rect.Width, h = rect.Height;
        int x0 = rect.X, y0 = rect.Y;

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

        // Remove tiny 1px isolated specks
        for (int y = 1; y < h - 1; y++) {
            for (int x = 1; x < w - 1; x++) {
                if (bg[x, y]) continue;
                int n = 0;
                for (int dy = -1; dy <= 1; dy++)
                    for (int dx = -1; dx <= 1; dx++)
                        if ((dx != 0 || dy != 0) && !bg[x + dx, y + dy]) n++;
                if (n <= 1) bg[x, y] = true;
            }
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

    static Bitmap DownscaleQuantize(Bitmap src, int targetW, int targetH, int pad) {
        Bitmap dst = new Bitmap(targetW + pad * 2, targetH + pad * 2, PixelFormat.Format32bppArgb);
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
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 58) dark++;
                        }
                    }
                }
                if (samples.Count == 0 || samples.Count * 100 < total * 34) continue;
                if (dark * 100 >= samples.Count * 36) {
                    dst.SetPixel(ox + pad, oy + pad, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox + pad, oy + pad, SnapPalette(samples[samples.Count / 2]));
            }
        }
        return dst;
    }

    public static Bitmap ExtractRectFitHeight(Bitmap sheet, Rectangle rect, int targetH, int pad) {
        using (Bitmap crop = ExtractRectCropped(sheet, rect)) {
            int targetW = Math.Max(1, (int)Math.Round((double)crop.Width * targetH / Math.Max(1, crop.Height)));
            return DownscaleQuantize(crop, targetW, targetH, pad);
        }
    }

    public static Bitmap ExtractCellFitHeight(Bitmap sheet, int cols, int rows, int col, int row, int targetH, int pad) {
        int cw = sheet.Width / cols, ch = sheet.Height / rows;
        int x0 = col * cw, y0 = row * ch;
        int w = (col == cols - 1) ? (sheet.Width - x0) : cw;
        int h = (row == rows - 1) ? (sheet.Height - y0) : ch;
        return ExtractRectFitHeight(sheet, new Rectangle(x0, y0, w, h), targetH, pad);
    }

    public static Bitmap ExtractCellFitWidth(Bitmap sheet, int cols, int rows, int col, int row, int targetW, int pad) {
        int cw = sheet.Width / cols, ch = sheet.Height / rows;
        int x0 = col * cw, y0 = row * ch;
        int w = (col == cols - 1) ? (sheet.Width - x0) : cw;
        int h = (row == rows - 1) ? (sheet.Height - y0) : ch;
        using (Bitmap crop = ExtractRectCropped(sheet, new Rectangle(x0, y0, w, h))) {
            int targetH = Math.Max(1, (int)Math.Round((double)crop.Height * targetW / Math.Max(1, crop.Width)));
            return DownscaleQuantize(crop, targetW, targetH, pad);
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$sprOut = "$root\public\assets\sprites"

# 1. Adventurer's Camp Tent (was 118x94 -> now ~168x134 = true 1:1 human scale!)
$campSheet = [System.Drawing.Bitmap]::FromFile("$artDir\camp_spritesheet_highland_1797811594203.jpg")
$tentRect = [System.Drawing.Rectangle]::new(0, 0, [int]($campSheet.Width * 0.52), [int]($campSheet.Height * 0.52))
$campTent = [StructureScale1to1Processor]::ExtractRectFitHeight($campSheet, $tentRect, 132, 1)
$campTent.Save("$sprOut\camp_tent.png", [System.Drawing.Imaging.ImageFormat]::Png)
$campSheet.Dispose()

# 2. Large Expedition Tent & Timber Construction Scaffolding (was 143x122 & 130x126 -> ~212x180 & ~193x186!)
$bldSheet = [System.Drawing.Bitmap]::FromFile("$artDir\large_tent_and_construction_sheet_1797878061253.jpg")
$largeTent = [StructureScale1to1Processor]::ExtractCellFitHeight($bldSheet, 2, 2, 0, 0, 178, 1)
$largeTent.Save("$sprOut\large_tent.png", [System.Drawing.Imaging.ImageFormat]::Png)
$scaffold = [StructureScale1to1Processor]::ExtractCellFitHeight($bldSheet, 2, 2, 0, 1, 184, 1)
$scaffold.Save("$sprOut\construction_scaffolding.png", [System.Drawing.Imaging.ImageFormat]::Png)
$bldSheet.Dispose()

# 3. Small House / Starter Cottage Tier 1 (was 199x182 -> ~285x260 = true ~50px doorway height!)
$cotSheet = [System.Drawing.Bitmap]::FromFile("$artDir\raw_cottage_tier1_1797786109295.jpg")
$cottage = [StructureScale1to1Processor]::ExtractCellFitHeight($cotSheet, 1, 1, 0, 0, 258, 1)
$cottage.Save("$sprOut\cottage_tier1.png", [System.Drawing.Imaging.ImageFormat]::Png)
$cotSheet.Dispose()

# 4. Craftsman's Workbench (was 62x54 -> ~83x72 = waist-high 1:1 crafting bench!)
$craftSheet = [System.Drawing.Bitmap]::FromFile("$artDir\crafting_world_sheet_1797883732598.jpg")
$workbench = [StructureScale1to1Processor]::ExtractCellFitHeight($craftSheet, 2, 1, 1, 0, 72, 0)
$workbench.Save("$sprOut\workbench.png", [System.Drawing.Imaging.ImageFormat]::Png)
$craftSheet.Dispose()

# 5. Rustic Town Task Board (was 42x56 -> ~57x76 = full overhead notice board!)
$boardSheet = [System.Drawing.Bitmap]::FromFile("$artDir\town_board_and_captive_post_sheet_1797892131627.jpg")
$board = [StructureScale1to1Processor]::ExtractCellFitHeight($boardSheet, 2, 1, 0, 0, 76, 0)
$board.Save("$sprOut\town_task_board.png", [System.Drawing.Imaging.ImageFormat]::Png)
$boardSheet.Dispose()

# 6. Timber Palisade Wall & Timber Fortress Gatehouse (was 66x70 & 112x121 -> 96x102 & 162x175!)
$timberSheet = [System.Drawing.Bitmap]::FromFile("$artDir\bandit_fortress_structures_sheet_final_1798231798541.jpg")
$palisade = [StructureScale1to1Processor]::ExtractCellFitWidth($timberSheet, 2, 2, 0, 0, 96, 0)
$palisade.Save("$sprOut\palisade_wall.png", [System.Drawing.Imaging.ImageFormat]::Png)
$tGateClosed = [StructureScale1to1Processor]::ExtractCellFitWidth($timberSheet, 2, 2, 1, 0, 162, 0)
$tGateClosed.Save("$sprOut\bandit_gate_closed.png", [System.Drawing.Imaging.ImageFormat]::Png)
$tGateOpen = [StructureScale1to1Processor]::ExtractCellFitWidth($timberSheet, 2, 2, 0, 1, 162, 0)
$tGateOpen.Save("$sprOut\bandit_gate_open.png", [System.Drawing.Imaging.ImageFormat]::Png)
$timberSheet.Dispose()

# 7. Stone Fortress Battlement Wall & Twin-Towered Stone Gatehouse (was 92x103 & 134x179 -> 138x154 & 196x262!)
$stoneSheet = [System.Drawing.Bitmap]::FromFile("$artDir\stone_fortress_structures_sheet_1798244436570.jpg")
$stoneWall = [StructureScale1to1Processor]::ExtractCellFitWidth($stoneSheet, 3, 1, 0, 0, 138, 0)
$stoneWall.Save("$sprOut\stone_fort_wall.png", [System.Drawing.Imaging.ImageFormat]::Png)
$sGateClosed = [StructureScale1to1Processor]::ExtractCellFitWidth($stoneSheet, 3, 1, 1, 0, 196, 0)
$sGateClosed.Save("$sprOut\stone_gate_closed.png", [System.Drawing.Imaging.ImageFormat]::Png)
$sGateOpen = [StructureScale1to1Processor]::ExtractCellFitWidth($stoneSheet, 3, 1, 2, 0, 196, 0)
$sGateOpen.Save("$sprOut\stone_gate_open.png", [System.Drawing.Imaging.ImageFormat]::Png)
$stoneSheet.Dispose()

Write-Output "=== NEW 1:1 HUMAN-SCALE STRUCTURE DIMENSIONS ==="
Write-Output ("camp_tent.png                : {0}x{1}" -f $campTent.Width, $campTent.Height)
Write-Output ("large_tent.png               : {0}x{1}" -f $largeTent.Width, $largeTent.Height)
Write-Output ("construction_scaffolding.png : {0}x{1}" -f $scaffold.Width, $scaffold.Height)
Write-Output ("cottage_tier1.png            : {0}x{1}" -f $cottage.Width, $cottage.Height)
Write-Output ("workbench.png                : {0}x{1}" -f $workbench.Width, $workbench.Height)
Write-Output ("town_task_board.png          : {0}x{1}" -f $board.Width, $board.Height)
Write-Output ("palisade_wall.png            : {0}x{1}" -f $palisade.Width, $palisade.Height)
Write-Output ("bandit_gate_closed.png       : {0}x{1}" -f $tGateClosed.Width, $tGateClosed.Height)
Write-Output ("bandit_gate_open.png         : {0}x{1}" -f $tGateOpen.Width, $tGateOpen.Height)
Write-Output ("stone_fort_wall.png          : {0}x{1}" -f $stoneWall.Width, $stoneWall.Height)
Write-Output ("stone_gate_closed.png        : {0}x{1}" -f $sGateClosed.Width, $sGateClosed.Height)
Write-Output ("stone_gate_open.png          : {0}x{1}" -f $sGateOpen.Width, $sGateOpen.Height)

# 8. Build 1:1 Human-Scale QA Comparison Sheet (Hero 50px + Heavy Knight 58px + Bandit King 68px beside structures!)
$hero = [System.Drawing.Bitmap]::FromFile("$sprOut\hero_se.png")
$knight = [System.Drawing.Bitmap]::FromFile("$sprOut\enemy_bandit_knight_se.png")
$king = [System.Drawing.Bitmap]::FromFile("$sprOut\enemy_bandit_king_se.png")

$qa = [System.Drawing.Bitmap]::new(1120, 620)
$g = [System.Drawing.Graphics]::FromImage($qa)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$g.Clear([System.Drawing.ColorTranslator]::FromHtml("#4E7B3C"))

# Top Row (y baseline = 290): Hero beside Camp Tent, Large Tent, Small House, Workbench & Town Board
$y1 = 290
$g.DrawImage($campTent, 20, $y1 - $campTent.Height)
$g.DrawImage($hero, 185, $y1 - 58)
$g.DrawImage($largeTent, 250, $y1 - $largeTent.Height)
$g.DrawImage($hero, 465, $y1 - 58)
$g.DrawImage($cottage, 530, $y1 - $cottage.Height)
$g.DrawImage($hero, 825, $y1 - 58)
$g.DrawImage($workbench, 900, $y1 - $workbench.Height)
$g.DrawImage($board, 1005, $y1 - $board.Height)

# Bottom Row (y baseline = 595): Palisade + Timber Gate + Hero/King, Stone Wall + Stone Gate Open + Heavy Knight/King
$y2 = 595
$g.DrawImage($palisade, 20, $y2 - $palisade.Height)
$g.DrawImage($tGateOpen, 130, $y2 - $tGateOpen.Height)
$g.DrawImage($hero, 182, $y2 - 72)
$g.DrawImage($stoneWall, 330, $y2 - $stoneWall.Height)
$g.DrawImage($knight, 478, $y2 - $knight.Height - 6)
$g.DrawImage($sGateOpen, 550, $y2 - $sGateOpen.Height)
$g.DrawImage($king, 624, $y2 - $king.Height - 28)
$g.DrawImage($sGateClosed, 780, $y2 - $sGateClosed.Height)
$g.DrawImage($knight, 995, $y2 - $knight.Height - 6)

$qa.Save("$artDir\structures_1to1_scale_qa.png", [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $qa.Dispose(); $hero.Dispose(); $knight.Dispose(); $king.Dispose()
foreach ($b in @($campTent,$largeTent,$scaffold,$cottage,$workbench,$board,$palisade,$tGateClosed,$tGateOpen,$stoneWall,$sGateClosed,$sGateOpen)) { $b.Dispose() }
