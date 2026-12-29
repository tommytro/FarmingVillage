Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

public static class LivestockProcessor {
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

    static Bitmap ExtractFitHeight(Bitmap sheet, double fx0, double fy0, double fx1, double fy1, int targetH) {
        int x0 = Math.Max(0, (int)Math.Round(sheet.Width * fx0));
        int y0 = Math.Max(0, (int)Math.Round(sheet.Height * fy0));
        int x1 = Math.Min(sheet.Width, (int)Math.Round(sheet.Width * fx1));
        int y1 = Math.Min(sheet.Height, (int)Math.Round(sheet.Height * fy1));
        int w = Math.Max(1, x1 - x0), h = Math.Max(1, y1 - y0);

        bool[,] bg = new bool[w, h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y))) bg[x, y] = true;
        for (int p = 0; p < 2; p++) {
            bool[,] b2 = (bool[,])bg.Clone();
            for (int y = 1; y < h - 1; y++)
                for (int x = 1; x < w - 1; x++)
                    if (!bg[x, y] && (bg[x-1,y]||bg[x+1,y]||bg[x,y-1]||bg[x,y+1]) && IsMagentaHalo(sheet.GetPixel(x0+x,y0+y)))
                        b2[x, y] = true;
            bg = b2;
        }
        int[,] comp = new int[w, h];
        int cid = 0, bestCid = 0, bestCnt = 0;
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) {
            if (bg[x, y] || comp[x, y] != 0) continue;
            cid++; int cnt = 0;
            Queue<int> q = new Queue<int>();
            comp[x, y] = cid; q.Enqueue(y * w + x);
            while (q.Count > 0) {
                int idx = q.Dequeue(); cnt++;
                int cx = idx % w, cy = idx / w;
                int[] dxs = {-1,1,0,0}, dys = {0,0,-1,1};
                for (int k = 0; k < 4; k++) {
                    int nx = cx + dxs[k], ny = cy + dys[k];
                    if (nx>=0 && ny>=0 && nx<w && ny<h && !bg[nx,ny] && comp[nx,ny]==0) {
                        comp[nx,ny]=cid; q.Enqueue(ny*w+nx);
                    }
                }
            }
            if (cnt > bestCnt) { bestCnt = cnt; bestCid = cid; }
        }
        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++)
            if (comp[x, y] == bestCid) {
                if (x < minX) minX = x; if (y < minY) minY = y;
                if (x > maxX) maxX = x; if (y > maxY) maxY = y;
            }
        int cw = maxX - minX + 1, ch = maxY - minY + 1;
        int targetW = Math.Max(1, (int)Math.Round((double)cw * targetH / Math.Max(1, ch)));
        Bitmap dst = new Bitmap(targetW, targetH, PixelFormat.Format32bppArgb);
        double sx = (double)cw / targetW, sy = (double)ch / targetH;
        for (int oy = 0; oy < targetH; oy++) {
            int iy0 = (int)Math.Floor(oy * sy), iy1 = Math.Min(ch, Math.Max(iy0 + 1, (int)Math.Ceiling((oy + 1) * sy)));
            for (int ox = 0; ox < targetW; ox++) {
                int ix0 = (int)Math.Floor(ox * sx), ix1 = Math.Min(cw, Math.Max(ix0 + 1, (int)Math.Ceiling((ox + 1) * sx)));
                int tot = 0, dark = 0;
                List<Color> smp = new List<Color>();
                for (int y = iy0; y < iy1; y++) for (int x = ix0; x < ix1; x++) {
                    tot++;
                    if (comp[minX + x, minY + y] == bestCid) {
                        Color c = sheet.GetPixel(x0 + minX + x, y0 + minY + y);
                        smp.Add(c);
                        if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 58) dark++;
                    }
                }
                if (smp.Count == 0 || smp.Count * 100 < tot * 28) continue;
                if (dark * 100 >= smp.Count * 35) dst.SetPixel(ox, oy, Ink);
                else {
                    smp.Sort((a, b) => (a.R*299+a.G*587+a.B*114).CompareTo(b.R*299+b.G*587+b.B*114));
                    dst.SetPixel(ox, oy, SnapPalette(smp[smp.Count / 2]));
                }
            }
        }
        return dst;
    }

    public static void Run(string rawPath, string sprDir, string heroPath, string qaPath) {
        string[] species = { "chicken", "sheep", "cow", "donkey", "horse" };
        int[] heights = { 21, 29, 36, 37, 46 };
        double[] colBounds = { 0.0, 0.20, 0.40, 0.60, 0.80, 1.0 };
        using (Bitmap sheet = new Bitmap(rawPath))
        using (Bitmap qa = new Bitmap(820, 310, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(qa)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            g.Clear(Hex("#1E2024"));
            using (Font tf = new Font("Consolas", 11, FontStyle.Bold))
            using (Font lf = new Font("Consolas", 9, FontStyle.Bold))
            using (Brush ivory = new SolidBrush(Hex("#F5F2E0")))
            using (Brush meadow = new SolidBrush(Hex("#72A44C"))) {
                g.DrawString("CONCEPT MATCH QA (2x w/ Hero) — FARM ANIMALS & LIVESTOCK (SE / NE)", tf, ivory, 14, 10);
                g.FillRectangle(meadow, 14, 38, 792, 258);
                using (Bitmap hero = new Bitmap(heroPath)) {
                    g.DrawImage(hero, 24, 162 - hero.Height * 2 + 12, hero.Width * 2, hero.Height * 2);
                    g.DrawString("Hero", lf, ivory, 62, 168);
                }
                for (int i = 0; i < 5; i++) {
                    using (Bitmap se = ExtractFitHeight(sheet, colBounds[i], 0.02, colBounds[i+1], 0.50, heights[i]))
                    using (Bitmap ne = ExtractFitHeight(sheet, colBounds[i], 0.50, colBounds[i+1], 0.98, heights[i])) {
                        string sePath = Path.Combine(sprDir, "animal_" + species[i] + "_se.png");
                        string nePath = Path.Combine(sprDir, "animal_" + species[i] + "_ne.png");
                        se.Save(sePath, ImageFormat.Png);
                        ne.Save(nePath, ImageFormat.Png);
                        Console.WriteLine(species[i] + ": SE " + se.Width + "x" + se.Height + ", NE " + ne.Width + "x" + ne.Height);

                        int cx = 195 + i * 130;
                        g.DrawImage(se, cx - se.Width, 162 - se.Height * 2, se.Width * 2, se.Height * 2);
                        g.DrawString(species[i] + " SE", lf, ivory, cx - 34, 168);
                        g.DrawImage(ne, cx - ne.Width, 274 - ne.Height * 2, ne.Width * 2, ne.Height * 2);
                        g.DrawString(species[i] + " NE", lf, ivory, cx - 34, 278);
                    }
                }
            }
            qa.Save(qaPath, ImageFormat.Png);
            Console.WriteLine("QA -> " + qaPath);
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing
$art = "C:\Users\tocot\.gemini\antigravity\brain\0f49f589-3dcb-475a-8ff2-22a0f52b7949"
$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
[LivestockProcessor]::Run(
    "$art\farm_animals_sheet_v2_1798438753668.jpg",
    "$root\public\assets\sprites",
    "$root\public\assets\sprites\hero_se.png",
    "$art\qa_livestock.png"
)