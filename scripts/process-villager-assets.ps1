Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class VillagerAssetProcessor {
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
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 60) dark++;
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
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row)) {
            int targetW = Math.Max(1, (int)Math.Round((double)crop.Width * targetH / Math.Max(1, crop.Height)));
            return DownscaleQuantize(crop, targetW, targetH);
        }
    }

    public static void BuildQaSheet(string conceptPath, string heroPath, string[] spritePaths, string[] labels, string outPath) {
        int scale = 3;
        int w = 900, h = 520;
        using (Bitmap qa = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(qa)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
            g.Clear(ColorTranslator.FromHtml("#1E2024"));

            using (Font titleFont = new Font("Consolas", 12, FontStyle.Bold))
            using (Font labelFont = new Font("Consolas", 10, FontStyle.Bold))
            using (Brush ivory = new SolidBrush(ColorTranslator.FromHtml("#F5F2E0")))
            using (Brush grass = new SolidBrush(ColorTranslator.FromHtml("#72A44C"))) {
                g.DrawString("CONCEPT MATCH QA — VILLAGERS & TOWN TASK BOARD (Clear-Sky Highland 40)", titleFont, ivory, 16, 12);

                using (Bitmap concept = new Bitmap(conceptPath)) {
                    g.DrawImage(concept, new Rectangle(16, 44, 340, 210));
                }
                g.DrawString("Master Reference (palette_h2_clear_highland.jpg)", labelFont, ivory, 16, 260);

                // Side-by-side scale check with approved Hero sprite!
                g.FillRectangle(grass, 376, 44, 508, 456);
                g.DrawString("3x Pixel Inspection on Highland Meadow (incl. Hero Scale Anchor)", labelFont, ivory, 376, 24);

                int[] xs = new int[] { 400, 505, 610, 715, 815, 425, 635 };
                int[] ys = new int[] { 225, 225, 225, 225, 225, 445, 445 };

                using (Bitmap hero = new Bitmap(heroPath)) {
                    int hw = hero.Width * scale, hh = hero.Height * scale;
                    g.DrawImage(hero, new Rectangle(xs[0] - hw / 2, ys[0] - hh, hw, hh));
                    g.DrawString("Hero (Ref)", labelFont, ivory, xs[0] - 34, ys[0] + 6);
                }

                for (int i = 0; i < spritePaths.Length; i++) {
                    using (Bitmap sp = new Bitmap(spritePaths[i])) {
                        int sw = sp.Width * scale, sh = sp.Height * scale;
                        int px = xs[i + 1] - sw / 2;
                        int py = ys[i + 1] - sh;
                        g.DrawImage(sp, new Rectangle(px, py, sw, sh));
                        g.DrawString(labels[i], labelFont, ivory, xs[i + 1] - 40, ys[i + 1] + 6);
                    }
                }
            }
            qa.Save(outPath, ImageFormat.Png);
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$villSheet = New-Object System.Drawing.Bitmap "$artDir\villagers_sheet_1797892126096.jpg"
$propSheet = New-Object System.Drawing.Bitmap "$artDir\town_board_and_captive_post_sheet_1797892131627.jpg"

$sprDir = "$root\public\assets\sprites"

$fSE = [VillagerAssetProcessor]::ExtractFitHeight($villSheet, 2, 2, 0, 0, 49)
$fNE = [VillagerAssetProcessor]::ExtractFitHeight($villSheet, 2, 2, 1, 0, 49)
$mSE = [VillagerAssetProcessor]::ExtractFitHeight($villSheet, 2, 2, 0, 1, 50)
$mNE = [VillagerAssetProcessor]::ExtractFitHeight($villSheet, 2, 2, 1, 1, 50)
$board = [VillagerAssetProcessor]::ExtractFitHeight($propSheet, 2, 1, 0, 0, 56)
$post = [VillagerAssetProcessor]::ExtractFitHeight($propSheet, 2, 1, 1, 0, 44)

$fSE.Save("$sprDir\villager_female_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$fNE.Save("$sprDir\villager_female_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mSE.Save("$sprDir\villager_male_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mNE.Save("$sprDir\villager_male_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)
$board.Save("$sprDir\town_task_board.png", [System.Drawing.Imaging.ImageFormat]::Png)
$post.Save("$sprDir\captive_post.png", [System.Drawing.Imaging.ImageFormat]::Png)

Write-Host ("Female SE: {0}x{1}, NE: {2}x{3}" -f $fSE.Width, $fSE.Height, $fNE.Width, $fNE.Height)
Write-Host ("Male   SE: {0}x{1}, NE: {2}x{3}" -f $mSE.Width, $mSE.Height, $mNE.Width, $mNE.Height)
Write-Host ("Board: {0}x{1}, Captive Post: {2}x{3}" -f $board.Width, $board.Height, $post.Width, $post.Height)

$fSE.Dispose(); $fNE.Dispose(); $mSE.Dispose(); $mNE.Dispose(); $board.Dispose(); $post.Dispose()
$villSheet.Dispose(); $propSheet.Dispose()

[VillagerAssetProcessor]::BuildQaSheet(
    "$root\docs\concept-art\palettes\palette_h2_clear_highland.jpg",
    "$sprDir\hero_se.png",
    @(
        "$sprDir\villager_female_se.png",
        "$sprDir\villager_female_ne.png",
        "$sprDir\villager_male_se.png",
        "$sprDir\villager_male_ne.png",
        "$sprDir\town_task_board.png",
        "$sprDir\captive_post.png"
    ),
    @("Female SE", "Female NE", "Male SE", "Male NE", "Town Task Board", "Captive Post"),
    "$artDir\villagers_assets_qa.png"
)
Write-Host "QA Sheet written to $artDir\villagers_assets_qa.png"
