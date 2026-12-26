Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class DefenseAssetProcessor {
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
                    crop.SetPixel(x, y, Color.FromArgb(255, sheet.GetPixel(x0 + minX + x, y0 + minY + y)));
        return crop;
    }

    static Bitmap ResizeAndQuantize(Bitmap src, int targetMaxW, int targetMaxH) {
        double scale = Math.Min((double)targetMaxW / src.Width, (double)targetMaxH / src.Height);
        int dw = Math.Max(1, (int)Math.Round(src.Width * scale));
        int dh = Math.Max(1, (int)Math.Round(src.Height * scale));
        Bitmap dst = new Bitmap(dw, dh, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(dst)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
            g.DrawImage(src, 0, 0, dw, dh);
        }
        // Threshold alpha & hard-quantize to Clear-Sky Highland 40
        for (int y = 0; y < dh; y++) {
            for (int x = 0; x < dw; x++) {
                Color c = dst.GetPixel(x, y);
                if (c.A < 130 || IsMagentaKey(c) || IsMagentaHalo(c)) {
                    dst.SetPixel(x, y, Color.FromArgb(0, 0, 0, 0));
                } else {
                    dst.SetPixel(x, y, SnapPalette(Color.FromArgb(255, c.R, c.G, c.B)));
                }
            }
        }
        return dst;
    }

    public static void Run(string rawPath, string outDir, string conceptPath, string heroPath, string qaPath) {
        using (Bitmap sheet = new Bitmap(rawPath)) {
            var specs = new[] {
                new { col = 0, row = 0, name = "watchtower.png", mw = 116, mh = 178 },
                new { col = 1, row = 0, name = "ballista_tower.png", mw = 96, mh = 92 },
                new { col = 0, row = 1, name = "spike_trap.png", mw = 52, mh = 36 },
                new { col = 1, row = 1, name = "guard_post.png", mw = 50, mh = 88 }
            };
            Bitmap[] processed = new Bitmap[4];
            for (int i = 0; i < specs.Length; i++) {
                var s = specs[i];
                using (Bitmap crop = ExtractCellCropped(sheet, 2, 2, s.col, s.row)) {
                    Bitmap res = ResizeAndQuantize(crop, s.mw, s.mh);
                    string outPath = System.IO.Path.Combine(outDir, s.name);
                    res.Save(outPath, ImageFormat.Png);
                    Console.WriteLine(s.name + " -> " + res.Width + "x" + res.Height);
                    processed[i] = res;
                }
            }

            // Build 1:1 Concept Match QA Sheet (meadow background + concept crop + hero scale check!)
            Bitmap qa = new Bitmap(680, 260, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(qa)) {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
                g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
                g.Clear(Hex("#72A44C"));
                using (Bitmap concept = new Bitmap(conceptPath)) {
                    g.DrawImage(concept, new Rectangle(12, 16, 200, 200), new Rectangle(240, 260, 200, 200), GraphicsUnit.Pixel);
                }
                using (Bitmap hero = new Bitmap(heroPath)) {
                    g.DrawImage(hero, 232, 198 - hero.Height, hero.Width, hero.Height);
                }
                int curX = 290;
                for (int i = 0; i < processed.Length; i++) {
                    Bitmap p = processed[i];
                    g.DrawImage(p, curX, 198 - p.Height, p.Width, p.Height);
                    curX += p.Width + 16;
                }
            }
            qa.Save(qaPath, ImageFormat.Png);
            foreach (var p in processed) p.Dispose();
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing
$raw = 'C:\Users\tocot\.gemini\antigravity\brain\e65459a9-01f1-41de-8a5b-97c3750d4e5b\defense_fortifications_raw_1798304262306.jpg'
$outDir = 'c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites'
$concept = 'c:\Users\tocot\Documents\Projects\FarmingVillage\docs\concept-art\palettes\palette_h2_clear_highland.jpg'
$hero = 'c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites\hero_se.png'
$qa = 'C:\Users\tocot\.gemini\antigravity\brain\e65459a9-01f1-41de-8a5b-97c3750d4e5b\scratch\qa_defense_fortifications.png'
[DefenseAssetProcessor]::Run($raw, $outDir, $concept, $hero, $qa)
