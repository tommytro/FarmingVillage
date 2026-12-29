Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

public static class Batch2Processor {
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

    // Connected-component extractor: picks the single largest foreground cluster starting inside a seed box
    // so angled neighboring buildings (like coop fence / barn corner) NEVER bleed into each other!
    public static Bitmap ExtractLargestComponent(Bitmap sheet, double fx0, double fy0, double fx1, double fy1) {
        int x0 = Math.Max(0, (int)Math.Round(sheet.Width * fx0));
        int y0 = Math.Max(0, (int)Math.Round(sheet.Height * fy0));
        int x1 = Math.Min(sheet.Width, (int)Math.Round(sheet.Width * fx1));
        int y1 = Math.Min(sheet.Height, (int)Math.Round(sheet.Height * fy1));
        int w = Math.Max(1, x1 - x0);
        int h = Math.Max(1, y1 - y0);

        bool[,] bg = new bool[w, h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y)))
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

        int[,] comp = new int[w, h];
        int cid = 0, bestCid = 0, bestCount = 0;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (bg[x, y] || comp[x, y] != 0) continue;
                cid++;
                int count = 0;
                Queue<int> cq = new Queue<int>();
                comp[x, y] = cid;
                cq.Enqueue(y * w + x);
                while (cq.Count > 0) {
                    int idx = cq.Dequeue();
                    count++;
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
                if (count > bestCount) { bestCount = count; bestCid = cid; }
            }
        }

        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (comp[x, y] == bestCid) {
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
                if (comp[minX + x, minY + y] == bestCid)
                    crop.SetPixel(x, y, Color.FromArgb(255, sheet.GetPixel(x0 + minX + x, y0 + minY + y)));
        return crop;
    }

    public static Bitmap DownscaleQuantize(Bitmap src, int targetMaxW, int targetMaxH, bool crispOutlines, bool padSquare) {
        int fitW = padSquare ? (targetMaxW - 2) : targetMaxW;
        int fitH = padSquare ? (targetMaxH - 2) : targetMaxH;
        double scale = Math.Min((double)fitW / src.Width, (double)fitH / src.Height);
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
                int minCov = crispOutlines ? 28 : 38;
                if (samples.Count == 0 || samples.Count * 100 < total * minCov) continue;
                if (dark * 100 >= samples.Count * (crispOutlines ? 34 : 44)) {
                    dst.SetPixel(ox, oy, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox, oy, SnapPalette(samples[samples.Count / 2]));
            }
        }
        if (!padSquare) return dst;
        Bitmap sq = new Bitmap(targetMaxW, targetMaxH, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(sq)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            g.DrawImage(dst, (targetMaxW - dw) / 2, (targetMaxH - dh) / 2, dw, dh);
        }
        dst.Dispose();
        return sq;
    }

    public static void Run(string sheltersPath, string iconsPath, string sprDir, string iconDir, string conceptPath, string heroPath, string qaSheltersPath, string qaIconsPath) {
        using (Bitmap s = new Bitmap(sheltersPath)) {
            // Use wide bounding windows + largest connected component so angled buildings stay 100% isolated!
            var specs = new[] {
                new { name = "chicken_coop.png", x0 = 0.01, y0 = 0.36, x1 = 0.32, y1 = 0.94, mw = 192, mh = 160, crisp = true },
                new { name = "livestock_barn.png", x0 = 0.24, y0 = 0.06, x1 = 0.67, y1 = 0.88, mw = 266, mh = 244, crisp = false },
                new { name = "horse_stable.png", x0 = 0.61, y0 = 0.34, x1 = 0.99, y1 = 0.92, mw = 258, mh = 212, crisp = false }
            };
            List<Bitmap> outs = new List<Bitmap>();
            foreach (var sp in specs) {
                using (Bitmap crop = ExtractLargestComponent(s, sp.x0, sp.y0, sp.x1, sp.y1)) {
                    Bitmap res = DownscaleQuantize(crop, sp.mw, sp.mh, sp.crisp, false);
                    res.Save(Path.Combine(sprDir, sp.name), ImageFormat.Png);
                    Console.WriteLine(sp.name + " -> " + res.Width + "x" + res.Height + " (from " + crop.Width + "x" + crop.Height + ")");
                    outs.Add(res);
                }
            }
            using (Bitmap qa = new Bitmap(1020, 320, PixelFormat.Format32bppArgb))
            using (Graphics g = Graphics.FromImage(qa)) {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
                g.Clear(Hex("#1E2024"));
                using (Font tf = new Font("Consolas", 11, FontStyle.Bold))
                using (Font lf = new Font("Consolas", 9, FontStyle.Bold))
                using (Brush ivory = new SolidBrush(Hex("#F5F2E0")))
                using (Brush meadow = new SolidBrush(Hex("#72A44C"))) {
                    g.DrawString("CONCEPT MATCH QA (1:1 w/ Hero) — LIVESTOCK SHELTERS", tf, ivory, 14, 10);
                    if (File.Exists(conceptPath)) using (Bitmap c = new Bitmap(conceptPath)) g.DrawImage(c, new Rectangle(14, 40, 190, 114));
                    g.FillRectangle(meadow, 220, 40, 786, 266);
                    int[] xs = { 340, 570, 845 };
                    string[] names = { "Chicken Coop", "Livestock Barn", "Horse Stable" };
                    using (Bitmap hero = new Bitmap(heroPath)) {
                        for (int i = 0; i < outs.Count; i++) {
                            int by = 282;
                            g.DrawImage(outs[i], xs[i] - outs[i].Width / 2, by - outs[i].Height);
                            g.DrawImage(hero, xs[i] - outs[i].Width / 2 - 36, by - hero.Height + 6);
                            g.DrawString(names[i] + " (" + outs[i].Width + "x" + outs[i].Height + ")", lf, ivory, xs[i] - 75, by + 6);
                        }
                    }
                }
                qa.Save(qaSheltersPath, ImageFormat.Png);
                Console.WriteLine("QA -> " + qaSheltersPath);
            }
            foreach (var b in outs) b.Dispose();
        }

        using (Bitmap ic = new Bitmap(iconsPath)) {
            string[,] grid = {
                { "icon_guard_leather_armor.png", "icon_soldier_iron_armor.png", "icon_knight_plate_armor.png", "icon_wedding_ring.png" },
                { "icon_animal_feed.png",         "icon_fresh_egg.png",          "icon_wool_fleece.png",        "icon_fresh_milk.png" },
                { "icon_highland_cheese.png",     "icon_highland_omelet.png",    "icon_highland_cod.png",       "icon_sea_bass.png" },
                { "icon_salted_cod.png",          "icon_herbal_poultice.png",    "icon_healing_salve.png",      "icon_crystal_elixir.png" }
            };
            using (Bitmap qa = new Bitmap(540, 326, PixelFormat.Format32bppArgb))
            using (Graphics g = Graphics.FromImage(qa)) {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
                g.Clear(Hex("#2A2C30"));
                using (Font tf = new Font("Consolas", 11, FontStyle.Bold))
                using (Brush ivory = new SolidBrush(Hex("#F5F2E0")))
                using (Brush slot = new SolidBrush(Hex("#34363C"))) {
                    g.DrawString("QA (1x / 2x) — 16 NEW ITEM ICONS (32x32 Clear-Sky Highland 40)", tf, ivory, 14, 10);
                    for (int r = 0; r < 4; r++) {
                        for (int c = 0; c < 4; c++) {
                            double fx0 = c * 0.25, fx1 = (c + 1) * 0.25;
                            double fy0 = r * 0.25, fy1 = (r + 1) * 0.25;
                            using (Bitmap crop = ExtractLargestComponent(ic, fx0, fy0, fx1, fy1))
                            using (Bitmap res = DownscaleQuantize(crop, 32, 32, true, true)) {
                                string fname = grid[r, c];
                                res.Save(Path.Combine(iconDir, fname), ImageFormat.Png);
                                int px = 22 + c * 126;
                                int py = 40 + r * 70;
                                g.FillRectangle(slot, px, py, 48, 48);
                                g.DrawImage(res, px + 8, py + 8, 32, 32);
                                using (Font lf = new Font("Consolas", 7)) {
                                    g.DrawString(fname.Replace("icon_", "").Replace(".png", ""), lf, ivory, px, py + 50);
                                }
                            }
                        }
                    }
                }
                qa.Save(qaIconsPath, ImageFormat.Png);
                Console.WriteLine("QA -> " + qaIconsPath);
            }
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing
$art = "C:\Users\tocot\.gemini\antigravity\brain\0f49f589-3dcb-475a-8ff2-22a0f52b7949"
$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
[Batch2Processor]::Run(
    "$art\livestock_shelters_sheet_v3_1798438666247.jpg",
    "$art\icon_sheet_highland_16_1798438667283.jpg",
    "$root\public\assets\sprites",
    "$root\public\assets\icons",
    "$root\docs\concept-art\palettes\palette_h2_clear_highland.jpg",
    "$root\public\assets\sprites\hero_se.png",
    "$art\qa_shelters.png",
    "$art\qa_icons.png"
)