Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class HouseInteriorProcessor {
    static readonly Color[] PALETTE = new Color[] {
        Hex("#1E2024"), Hex("#34363C"), Hex("#585856"), Hex("#F5F2E0"),
        Hex("#325432"), Hex("#4E7B3C"), Hex("#72A44C"), Hex("#98C462"), Hex("#B0D676"),
        Hex("#1E322C"), Hex("#2E4E38"), Hex("#446E3C"), Hex("#669448"),
        Hex("#503B2E"), Hex("#7E644C"), Hex("#B4A078"), Hex("#D8CCA4"),
        Hex("#4A4D50"), Hex("#6E706C"), Hex("#9E9C8E"), Hex("#CFCBB6"), Hex("#ECEAD8"),
        Hex("#542826"), Hex("#843E34"), Hex("#B45E4A"), Hex("#D6886E"),
        Hex("#3A2522"), Hex("#5C3C32"), Hex("#6E4730"), Hex("#805744"), Hex("#9A6B46"), Hex("#A87B5E"), Hex("#C09266"),
        Hex("#2E5664"), Hex("#528C94"), Hex("#92C8C8"),
        Hex("#2A4C72"), Hex("#4678A8"),
        Hex("#842C2C"), Hex("#C24A44"),
        Hex("#BD7E26"), Hex("#EAB444"), Hex("#F6D878"),
        Hex("#486E34"), Hex("#749C4C")
    };

    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }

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
        int minRB = Math.Min(c.R, c.B);
        return (minRB - c.G >= 52 && c.R >= 130 && c.B >= 130) || (c.R >= 195 && c.B >= 175 && c.G <= 135);
    }

    static bool IsMagentaFringe(Color c) {
        int minRB = Math.Min(c.R, c.B);
        return (minRB - c.G >= 22 && c.R > c.G + 20 && c.B > c.G + 20);
    }

    public static Bitmap ProcessInterior(Bitmap src, int targetH) {
        int w = src.Width, h = src.Height;
        bool[,] opaque = new bool[w, h];
        Color[,] cols = new Color[w, h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) {
                Color c = src.GetPixel(x, y);
                cols[x, y] = c;
                opaque[x, y] = !IsMagentaKey(c);
            }

        bool[,] cleaned = (bool[,])opaque.Clone();
        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (!opaque[x, y]) continue;
                bool touchesTrans = false;
                for (int dy = -1; dy <= 1 && !touchesTrans; dy++)
                    for (int dx = -1; dx <= 1; dx++) {
                        int nx = x + dx, ny = y + dy;
                        if (nx < 0 || ny < 0 || nx >= w || ny >= h || !opaque[nx, ny]) { touchesTrans = true; break; }
                    }
                if (touchesTrans && IsMagentaFringe(cols[x, y])) {
                    double lum = 0.299 * cols[x, y].R + 0.587 * cols[x, y].G + 0.114 * cols[x, y].B;
                    if (lum > 92) cleaned[x, y] = false;
                    else cols[x, y] = Color.FromArgb(255, 30, 32, 36);
                }
                if (cleaned[x, y]) {
                    if (x < minX) minX = x; if (y < minY) minY = y;
                    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
                }
            }
        }

        int cw = Math.Max(1, maxX - minX + 1), ch = Math.Max(1, maxY - minY + 1);
        double scale = (double)targetH / ch;
        int tw = Math.Max(1, (int)Math.Round(cw * scale));
        int th = targetH;

        Bitmap dst = new Bitmap(tw + 2, th + 2, PixelFormat.Format32bppArgb);
        for (int oy = 0; oy < th; oy++) {
            int iy0 = minY + Math.Max(0, (int)Math.Floor(oy / scale));
            int iy1 = minY + Math.Min(ch, Math.Max((int)Math.Floor(oy / scale) + 1, (int)Math.Ceiling((oy + 1) / scale)));
            for (int ox = 0; ox < tw; ox++) {
                int ix0 = minX + Math.Max(0, (int)Math.Floor(ox / scale));
                int ix1 = minX + Math.Min(cw, Math.Max((int)Math.Floor(ox / scale) + 1, (int)Math.Ceiling((ox + 1) / scale)));
                int total = 0, dark = 0;
                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++)
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        if (cleaned[x, y]) {
                            Color c = cols[x, y];
                            samples.Add(c);
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 54) dark++;
                        }
                    }
                if (samples.Count * 100 < total * 34 || samples.Count == 0) continue;
                if (dark * 100 >= samples.Count * 36) {
                    dst.SetPixel(ox + 1, oy + 1, Color.FromArgb(255, 30, 32, 36));
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                Color picked = samples[samples.Count / 2];
                if (IsMagentaFringe(picked)) picked = Color.FromArgb(255, 30, 32, 36);
                dst.SetPixel(ox + 1, oy + 1, SnapPalette(Color.FromArgb(255, picked.R, picked.G, picked.B)));
            }
        }
        return dst;
    }

    public static Bitmap DrawRuler(Bitmap sprite, int scale) {
        Bitmap outBmp = new Bitmap(sprite.Width * scale, sprite.Height * scale, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(outBmp)) {
            g.Clear(Color.FromArgb(255, 22, 24, 29));
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
            g.DrawImage(sprite, 0, 0, outBmp.Width, outBmp.Height);
            using (Pen pen20 = new Pen(Color.FromArgb(110, 82, 200, 232), 1))
            using (Pen pen10 = new Pen(Color.FromArgb(55, 255, 255, 255), 1))
            using (Font f = new Font("Consolas", 8, FontStyle.Bold))
            using (Brush br = new SolidBrush(Color.FromArgb(230, 246, 216, 120))) {
                for (int x = 0; x < sprite.Width; x += 10) {
                    g.DrawLine((x % 20 == 0) ? pen20 : pen10, x * scale, 0, x * scale, outBmp.Height);
                    if (x % 20 == 0) g.DrawString(x.ToString(), f, br, x * scale + 1, 1);
                }
                for (int y = 0; y < sprite.Height; y += 10) {
                    g.DrawLine((y % 20 == 0) ? pen20 : pen10, 0, y * scale, outBmp.Width, y * scale);
                    if (y % 20 == 0) g.DrawString(y.ToString(), f, br, 1, y * scale + 1);
                }
            }
        }
        return outBmp;
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$scratchDir = Join-Path $artDir "scratch"
New-Item -ItemType Directory -Force -Path $scratchDir | Out-Null

$raw = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "small_house_interior_1797879452387.jpg"))
$bHouseInt = [HouseInteriorProcessor]::ProcessInterior($raw, 266)
$raw.Dispose()
$bHouseInt.Save((Join-Path $root "public\assets\interiors\small_house_interior.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved small_house_interior.png ({0}x{1})" -f $bHouseInt.Width, $bHouseInt.Height)

$rInt = [HouseInteriorProcessor]::DrawRuler($bHouseInt, 2)
$rInt.Save((Join-Path $scratchDir "small_house_interior_ruler.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$rInt.Dispose()

$bCottage = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\cottage_tier1.png"))
$rCot = [HouseInteriorProcessor]::DrawRuler($bCottage, 2)
$rCot.Save((Join-Path $scratchDir "cottage_ruler.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$rCot.Dispose()
$bCottage.Dispose()

$bHouseInt.Dispose()
