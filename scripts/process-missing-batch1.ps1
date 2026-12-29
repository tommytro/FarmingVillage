Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

public static class MissingAssetProcessor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }
    static readonly Color Ink = Hex("#1E2024");

    // Locked Clear-Sky Highland 40 palette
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
        return Color.FromArgb(255, b.R, b.G, b.B);
    }

    static bool IsMagentaKey(Color c) {
        return (c.R > 145 && c.B > 135 && c.G < 135 && (c.R - c.G) > 48 && (c.B - c.G) > 42);
    }

    static bool IsMagentaHalo(Color c) {
        return (c.R > c.G + 20 && c.B > c.G + 16 && c.R > 92 && c.B > 86);
    }

    public static Bitmap ExtractBoxCropped(Bitmap sheet, double fx0, double fy0, double fx1, double fy1) {
        int x0 = Math.Max(0, (int)Math.Round(sheet.Width * fx0));
        int y0 = Math.Max(0, (int)Math.Round(sheet.Height * fy0));
        int x1 = Math.Min(sheet.Width, (int)Math.Round(sheet.Width * fx1));
        int y1 = Math.Min(sheet.Height, (int)Math.Round(sheet.Height * fy1));
        int w = Math.Max(1, x1 - x0);
        int h = Math.Max(1, y1 - y0);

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

        // Remove interior magenta holes (between railings, spokes, rigging, legs, staddle piers!)
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (!bg[x, y] && IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y)))
                    bg[x, y] = true;

        // 2-pass magenta fringe strip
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

        // Strip tiny stray specks (< 6 px connected components)
        int[,] comp = new int[w, h];
        int cid = 0;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (bg[x, y] || comp[x, y] != 0) continue;
                cid++;
                List<int> pts = new List<int>();
                Queue<int> cq = new Queue<int>();
                comp[x, y] = cid;
                cq.Enqueue(y * w + x);
                while (cq.Count > 0) {
                    int idx = cq.Dequeue();
                    pts.Add(idx);
                    int cx = idx % w, cy = idx / w;
                    int[] dxs = { -1, 1, 0, 0 };
                    int[] dys = { 0, 0, -1, 1 };
                    for (int k = 0; k < 4; k++) {
                        int nx = cx + dxs[k], ny = cy + dys[k];
                        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !bg[nx, ny] && comp[nx, ny] == 0) {
                            comp[nx, ny] = cid;
                            cq.Enqueue(ny * w + nx);
                        }
                    }
                }
                if (pts.Count < 8) {
                    foreach (int idx in pts) bg[idx % w, idx / w] = true;
                }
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
                    crop.SetPixel(x, y, Color.FromArgb(255, sheet.GetPixel(x0 + minX + x, y0 + minY + y)));
        return crop;
    }

    public static Bitmap DownscaleQuantize(Bitmap src, int targetMaxW, int targetMaxH, bool crispOutlines) {
        double scale = Math.Min((double)targetMaxW / src.Width, (double)targetMaxH / src.Height);
        int dw = Math.Max(1, (int)Math.Round(src.Width * scale));
        int dh = Math.Max(1, (int)Math.Round(src.Height * scale));
        Bitmap dst = new Bitmap(dw, dh, PixelFormat.Format32bppArgb);
        double sx = (double)src.Width / dw;
        double sy = (double)src.Height / dh;

        for (int oy = 0; oy < dh; oy++) {
            int iy0 = Math.Max(0, (int)Math.Floor(oy * sy));
            int iy1 = Math.Min(src.Height, Math.Max(iy0 + 1, (int)Math.Ceiling((oy + 1) * sy)));
            for (int ox = 0; ox < dw; ox++) {
                int ix0 = Math.Max(0, (int)Math.Floor(ox * sx));
                int ix1 = Math.Min(src.Width, Math.Max(ix0 + 1, (int)Math.Ceiling((ox + 1) * sx)));
                int total = 0, dark = 0;
                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++) {
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        Color c = src.GetPixel(x, y);
                        if (c.A > 128 && !IsMagentaKey(c) && !IsMagentaHalo(c)) {
                            samples.Add(c);
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 58) dark++;
                        }
                    }
                }
                int minCov = crispOutlines ? 30 : 38;
                if (samples.Count == 0 || samples.Count * 100 < total * minCov) continue;
                if (dark * 100 >= samples.Count * (crispOutlines ? 35 : 44)) {
                    dst.SetPixel(ox, oy, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox, oy, SnapPalette(samples[samples.Count / 2]));
            }
        }
        return dst;
    }

    public static void ProcessOne(Bitmap sheet, double fx0, double fy0, double fx1, double fy1, int maxW, int maxH, bool crispOutlines, string outPath) {
        using (Bitmap crop = ExtractBoxCropped(sheet, fx0, fy0, fx1, fy1))
        using (Bitmap res = DownscaleQuantize(crop, maxW, maxH, crispOutlines)) {
            res.Save(outPath, ImageFormat.Png);
            Console.WriteLine(Path.GetFileName(outPath) + " -> " + res.Width + "x" + res.Height + " (from " + crop.Width + "x" + crop.Height + ")");
        }
    }

    public static void BuildQaSheet(string title, string conceptPath, string heroPath, string[] paths, string[] labels, int scale, string outPath) {
        int cols = Math.Min(4, paths.Length);
        int rows = (int)Math.Ceiling((double)paths.Length / cols);
        int cellW = scale == 1 ? 300 : 165;
        int cellH = scale == 1 ? 280 : 190;
        int leftW = 240;
        int w = leftW + cols * cellW + 24;
        int h = Math.Max(340, 64 + rows * cellH);
        using (Bitmap qa = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(qa)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
            g.Clear(Hex("#1E2024"));
            using (Font tf = new Font("Consolas", 11, FontStyle.Bold))
            using (Font lf = new Font("Consolas", 9, FontStyle.Bold))
            using (Brush ivory = new SolidBrush(Hex("#F5F2E0")))
            using (Brush meadow = new SolidBrush(Hex("#72A44C"))) {
                g.DrawString(title, tf, ivory, 14, 12);
                if (File.Exists(conceptPath)) {
                    using (Bitmap c = new Bitmap(conceptPath)) {
                        g.DrawImage(c, new Rectangle(14, 44, 210, 126));
                    }
                    g.DrawString("palette_h2_clear_highland", lf, ivory, 14, 176);
                }
                if (File.Exists(heroPath)) {
                    g.FillRectangle(meadow, 14, 200, 210, 110);
                    using (Bitmap hero = new Bitmap(heroPath)) {
                        int hw = hero.Width * scale, hh = hero.Height * scale;
                        g.DrawImage(hero, new Rectangle(119 - hw / 2, 290 - Math.Min(hh, 90), Math.Min(hw, 180), Math.Min(hh, 90)));
                    }
                    g.DrawString("Hero ref (" + scale + "x)", lf, ivory, 14, 314);
                }
                g.FillRectangle(meadow, leftW, 44, cols * cellW, rows * cellH);
                for (int i = 0; i < paths.Length; i++) {
                    int col = i % cols, row = i / cols;
                    int cx = leftW + col * cellW + cellW / 2;
                    int by = 44 + (row + 1) * cellH - 28;
                    if (File.Exists(paths[i])) {
                        using (Bitmap sp = new Bitmap(paths[i])) {
                            int sw = sp.Width * scale, sh = sp.Height * scale;
                            g.DrawImage(sp, new Rectangle(cx - sw / 2, by - sh, sw, sh));
                            if (File.Exists(heroPath) && scale == 1) {
                                using (Bitmap hero = new Bitmap(heroPath)) {
                                    g.DrawImage(hero, new Rectangle(cx - sw / 2 - 36, by - hero.Height + 6, hero.Width, hero.Height));
                                }
                            }
                            g.DrawString(labels[i] + " (" + sp.Width + "x" + sp.Height + ")", lf, ivory, leftW + col * cellW + 8, by + 6);
                        }
                    }
                }
            }
            qa.Save(outPath, ImageFormat.Png);
            Console.WriteLine("QA -> " + outPath);
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
$art = "C:\Users\tocot\.gemini\antigravity\brain\0f49f589-3dcb-475a-8ff2-22a0f52b7949"
$spr = "$root\public\assets\sprites"
$concept = "$root\docs\concept-art\palettes\palette_h2_clear_highland.jpg"
$hero = "$spr\hero_se.png"

# Sheet 1A: Infirmary & Granary
$s1a = New-Object System.Drawing.Bitmap "$art\infirmary_granary_sheet_v2_1798438509078.jpg"
[MissingAssetProcessor]::ProcessOne($s1a, 0.01, 0.04, 0.51, 0.96, 280, 250, $false, "$spr\infirmary.png")
[MissingAssetProcessor]::ProcessOne($s1a, 0.53, 0.08, 0.97, 0.96, 224, 212, $false, "$spr\granary.png")
$s1a.Dispose()

# Sheet 1B: Timber Longhouse & Blacksmith Forge
$s1b = New-Object System.Drawing.Bitmap "$art\longhouse_and_forge_spritesheet_1798438552734.jpg"
[MissingAssetProcessor]::ProcessOne($s1b, 0.01, 0.04, 0.51, 0.96, 288, 252, $false, "$spr\timber_longhouse.png")
[MissingAssetProcessor]::ProcessOne($s1b, 0.51, 0.04, 0.99, 0.97, 228, 216, $false, "$spr\blacksmith_forge.png")
$s1b.Dispose()

# Sheet 3A: Market Chest, Trade Cart, Trade Ship SE & NE
$s3a = New-Object System.Drawing.Bitmap "$art\highland_merchant_sprites_2x2_fixed_1798438607562.jpg"
[MissingAssetProcessor]::ProcessOne($s3a, 0.02, 0.02, 0.49, 0.49, 58, 56, $true, "$spr\market_chest.png")
[MissingAssetProcessor]::ProcessOne($s3a, 0.51, 0.04, 0.98, 0.49, 60, 48, $true, "$spr\trade_cart.png")
[MissingAssetProcessor]::ProcessOne($s3a, 0.01, 0.50, 0.50, 0.99, 118, 118, $false, "$spr\trade_ship_se.png")
[MissingAssetProcessor]::ProcessOne($s3a, 0.50, 0.50, 0.99, 0.99, 118, 118, $false, "$spr\trade_ship_ne.png")
$s3a.Dispose()

# Sheet 3B: Cave Goblin & Cavern Spider (SE & NE)
$s3b = New-Object System.Drawing.Bitmap "$art\highland_cave_enemies_sheet_1798438580719.jpg"
[MissingAssetProcessor]::ProcessOne($s3b, 0.14, 0.06, 0.47, 0.54, 42, 42, $true, "$spr\enemy_goblin_se.png")
[MissingAssetProcessor]::ProcessOne($s3b, 0.52, 0.06, 0.85, 0.54, 42, 42, $true, "$spr\enemy_goblin_ne.png")
[MissingAssetProcessor]::ProcessOne($s3b, 0.14, 0.55, 0.48, 0.96, 44, 34, $true, "$spr\enemy_spider_se.png")
[MissingAssetProcessor]::ProcessOne($s3b, 0.52, 0.55, 0.85, 0.96, 44, 34, $true, "$spr\enemy_spider_ne.png")
$s3b.Dispose()

# Build 1:1 Concept Match QA Sheets
[MissingAssetProcessor]::BuildQaSheet(
    "CONCEPT MATCH QA (1:1 w/ Hero) — BUILDINGS 1A & 1B",
    $concept, $hero,
    @("$spr\infirmary.png", "$spr\granary.png", "$spr\timber_longhouse.png", "$spr\blacksmith_forge.png"),
    @("Infirmary", "Granary", "Longhouse", "Forge"),
    1, "$art\qa_buildings_1ab.png"
)

[MissingAssetProcessor]::BuildQaSheet(
    "CONCEPT MATCH QA (1:1) — TRADE, SHIPS & CAVE ENEMIES",
    $concept, $hero,
    @("$spr\market_chest.png", "$spr\trade_cart.png", "$spr\trade_ship_se.png", "$spr\trade_ship_ne.png",
      "$spr\enemy_goblin_se.png", "$spr\enemy_goblin_ne.png", "$spr\enemy_spider_se.png", "$spr\enemy_spider_ne.png"),
    @("Market Chest", "Trade Cart", "Ship SE", "Ship NE", "Goblin SE", "Goblin NE", "Spider SE", "Spider NE"),
    2, "$art\qa_trade_enemies.png"
)
