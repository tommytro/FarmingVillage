Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

public static class FishingAssetProcessor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }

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
        return Color.FromArgb(c.A, b.R, b.G, b.B);
    }

    static bool IsMagentaKey(Color c) {
        return (c.R > 150 && c.B > 140 && c.G < 135 && (c.R - c.G) > 50 && (c.B - c.G) > 42);
    }

    static bool IsMagentaHalo(Color c) {
        return (c.R > c.G + 20 && c.B > c.G + 16 && c.R > 95 && c.B > 90);
    }

    static Bitmap ExtractBoxCropped(Bitmap sheet, double fx0, double fy0, double fx1, double fy1) {
        int x0 = Math.Max(0, (int)Math.Round(sheet.Width * fx0));
        int y0 = Math.Max(0, (int)Math.Round(sheet.Height * fy0));
        int x1 = Math.Min(sheet.Width, (int)Math.Round(sheet.Height > 0 ? sheet.Width * fx1 : 0));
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
                    crop.SetPixel(x, y, Color.FromArgb(255, sheet.GetPixel(x0 + minX + x, y0 + minY + y)));
        return crop;
    }

    static Bitmap ResizeAndQuantize(Bitmap src, int targetMaxW, int targetMaxH, bool padSquareIcon, bool flipX) {
        double scale = Math.Min((double)targetMaxW / src.Width, (double)targetMaxH / src.Height);
        int dw = Math.Max(1, (int)Math.Round(src.Width * scale));
        int dh = Math.Max(1, (int)Math.Round(src.Height * scale));
        Bitmap scaled = new Bitmap(dw, dh, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(scaled)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
            g.DrawImage(src, 0, 0, dw, dh);
        }
        if (flipX) scaled.RotateFlip(RotateFlipType.RotateNoneFlipX);

        for (int y = 0; y < dh; y++) {
            for (int x = 0; x < dw; x++) {
                Color c = scaled.GetPixel(x, y);
                if (c.A < 130 || IsMagentaKey(c) || IsMagentaHalo(c)) {
                    scaled.SetPixel(x, y, Color.FromArgb(0, 0, 0, 0));
                } else {
                    scaled.SetPixel(x, y, SnapPalette(Color.FromArgb(255, c.R, c.G, c.B)));
                }
            }
        }

        if (!padSquareIcon) return scaled;
        Bitmap sq = new Bitmap(targetMaxW, targetMaxH, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(sq)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            int ox = (targetMaxW - dw) / 2;
            int oy = (targetMaxH - dh) / 2;
            g.DrawImage(scaled, ox, oy, dw, dh);
        }
        scaled.Dispose();
        return sq;
    }

    public static void Run(string rawPath, string spritesDir, string iconsDir, string heroPath, string qaPath) {
        using (Bitmap sheet = new Bitmap(rawPath)) {
            var worldSpecs = new[] {
                new { name = "lake_dock.png", fx0 = 0.02, fy0 = 0.06, fx1 = 0.39, fy1 = 0.45, mw = 136, mh = 104, flip = false },
                new { name = "wooden_rowboat_se.png", fx0 = 0.40, fy0 = 0.06, fx1 = 0.67, fy1 = 0.42, mw = 76, mh = 56, flip = false },
                new { name = "wooden_rowboat_ne.png", fx0 = 0.68, fy0 = 0.06, fx1 = 0.96, fy1 = 0.42, mw = 76, mh = 56, flip = false }
            };
            var iconSpecs = new[] {
                new { name = "icon_fishing_rod.png", fx0 = 0.08, fy0 = 0.46, fx1 = 0.30, fy1 = 0.70, size = 32 },
                new { name = "icon_brook_trout.png", fx0 = 0.30, fy0 = 0.48, fx1 = 0.50, fy1 = 0.69, size = 32 },
                new { name = "icon_pond_perch.png", fx0 = 0.50, fy0 = 0.48, fx1 = 0.70, fy1 = 0.69, size = 32 },
                new { name = "icon_highland_salmon.png", fx0 = 0.70, fy0 = 0.48, fx1 = 0.92, fy1 = 0.69, size = 32 },
                new { name = "icon_silver_pike.png", fx0 = 0.08, fy0 = 0.74, fx1 = 0.30, fy1 = 0.93, size = 32 },
                new { name = "icon_grilled_fish.png", fx0 = 0.30, fy0 = 0.72, fx1 = 0.50, fy1 = 0.95, size = 32 },
                new { name = "icon_smoked_salmon.png", fx0 = 0.50, fy0 = 0.72, fx1 = 0.71, fy1 = 0.95, size = 32 },
                new { name = "icon_fish_chowder.png", fx0 = 0.71, fy0 = 0.72, fx1 = 0.91, fy1 = 0.95, size = 32 }
            };

            List<Bitmap> worldBmps = new List<Bitmap>();
            foreach (var s in worldSpecs) {
                using (Bitmap crop = ExtractBoxCropped(sheet, s.fx0, s.fy0, s.fx1, s.fy1)) {
                    Bitmap res = ResizeAndQuantize(crop, s.mw, s.mh, false, s.flip);
                    res.Save(Path.Combine(spritesDir, s.name), ImageFormat.Png);
                    Console.WriteLine(s.name + " -> " + res.Width + "x" + res.Height);
                    worldBmps.Add(res);
                }
            }
            List<Bitmap> iconBmps = new List<Bitmap>();
            foreach (var s in iconSpecs) {
                using (Bitmap crop = ExtractBoxCropped(sheet, s.fx0, s.fy0, s.fx1, s.fy1)) {
                    Bitmap res = ResizeAndQuantize(crop, s.size, s.size, true, false);
                    res.Save(Path.Combine(iconsDir, s.name), ImageFormat.Png);
                    Console.WriteLine(s.name + " -> " + res.Width + "x" + res.Height);
                    iconBmps.Add(res);
                }
            }

            // Build 1:1 QA Sheet on Highland Water & Meadow background with hero scale check
            Bitmap qa = new Bitmap(560, 220, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(qa)) {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
                g.Clear(Hex("#3D7583"));
                using (SolidBrush meadow = new SolidBrush(Hex("#72A44C"))) {
                    g.FillRectangle(meadow, 0, 0, 560, 48);
                    g.FillRectangle(meadow, 0, 148, 560, 72);
                }
                g.DrawImage(worldBmps[0], 24, 38);
                if (File.Exists(heroPath)) {
                    using (Bitmap hero = new Bitmap(heroPath)) {
                        g.DrawImage(hero, 56, 32);
                    }
                }
                g.DrawImage(worldBmps[1], 196, 62);
                g.DrawImage(worldBmps[2], 304, 62);
                int ix = 24;
                foreach (var ic in iconBmps) {
                    g.DrawImage(ic, ix, 168);
                    ix += 44;
                }
            }
            qa.Save(qaPath, ImageFormat.Png);
            Console.WriteLine("QA sheet -> " + qaPath);

            foreach (var b in worldBmps) b.Dispose();
            foreach (var b in iconBmps) b.Dispose();
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing
$raw = "C:\Users\tocot\.gemini\antigravity\brain\bcd29816-0ef7-40b9-a4da-956b208a66c0\fishing_dock_boats_icons_spritesheet_1798336531108.jpg"
$spritesDir = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites"
$iconsDir = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\icons"
$heroPath = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites\hero_se.png"
$qaPath = "C:\Users\tocot\.gemini\antigravity\brain\bcd29816-0ef7-40b9-a4da-956b208a66c0\fishing_qa_sheet.png"
[FishingAssetProcessor]::Run($raw, $spritesDir, $iconsDir, $heroPath, $qaPath)
