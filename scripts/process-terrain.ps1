Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class TerrainProcessor {
    static bool IsMagentaKey(Color c) {
        int r = c.R, g = c.G, b = c.B;
        int minRB = Math.Min(r, b);
        if (minRB - g >= 58 && r >= 135 && b >= 135) return true;
        if (r >= 200 && b >= 180 && g <= 130) return true;
        return false;
    }

    static bool IsMagentaFringe(Color c) {
        int r = c.R, g = c.G, b = c.B;
        int minRB = Math.Min(r, b);
        return (minRB - g >= 24 && r > g + 22 && b > g + 22);
    }

    // Crisp pixel-art downscale for full-bleed opaque tileable terrain swatches
    public static Bitmap DownscaleTile(Bitmap src, Rectangle crop, int outW, int outH) {
        Bitmap dst = new Bitmap(outW, outH, PixelFormat.Format32bppArgb);
        double sxScale = (double)crop.Width / outW;
        double syScale = (double)crop.Height / outH;

        for (int oy = 0; oy < outH; oy++) {
            int iy0 = crop.Y + Math.Max(0, (int)Math.Floor(oy * syScale));
            int iy1 = crop.Y + Math.Min(crop.Height, Math.Max((int)Math.Floor(oy * syScale) + 1, (int)Math.Ceiling((oy + 1) * syScale)));
            for (int ox = 0; ox < outW; ox++) {
                int ix0 = crop.X + Math.Max(0, (int)Math.Floor(ox * sxScale));
                int ix1 = crop.X + Math.Min(crop.Width, Math.Max((int)Math.Floor(ox * sxScale) + 1, (int)Math.Ceiling((ox + 1) * sxScale)));

                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++) {
                    for (int x = ix0; x < ix1; x++) {
                        samples.Add(src.GetPixel(x, y));
                    }
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                Color picked = samples[samples.Count / 2];
                dst.SetPixel(ox, oy, Color.FromArgb(255, picked.R, picked.G, picked.B));
            }
        }
        return dst;
    }

    public static Bitmap ProcessStairs(Bitmap src, int targetW) {
        int w = src.Width, h = src.Height;
        bool[,] opaque = new bool[w, h];
        Color[,] cols = new Color[w, h];
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                Color c = src.GetPixel(x, y);
                cols[x, y] = c;
                opaque[x, y] = !IsMagentaKey(c);
            }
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
                    if (lum > 95) cleaned[x, y] = false;
                    else cols[x, y] = Color.FromArgb(255, 30, 32, 36);
                }
                if (cleaned[x, y]) {
                    if (x < minX) minX = x; if (y < minY) minY = y;
                    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
                }
            }
        }
        int cw = maxX - minX + 1, ch = maxY - minY + 1;
        double scale = (double)targetW / cw;
        int targetH = Math.Max(1, (int)Math.Round(ch * scale));
        Bitmap dst = new Bitmap(targetW + 2, targetH + 2, PixelFormat.Format32bppArgb);
        for (int oy = 0; oy < targetH; oy++) {
            int iy0 = minY + Math.Max(0, (int)Math.Floor(oy / scale));
            int iy1 = minY + Math.Min(ch, Math.Max((int)Math.Floor(oy / scale) + 1, (int)Math.Ceiling((oy + 1) / scale)));
            for (int ox = 0; ox < targetW; ox++) {
                int ix0 = minX + Math.Max(0, (int)Math.Floor(ox / scale));
                int ix1 = minX + Math.Min(cw, Math.Max((int)Math.Floor(ox / scale) + 1, (int)Math.Ceiling((ox + 1) / scale)));
                int total = 0, dark = 0;
                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++) {
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        if (cleaned[x, y]) {
                            Color c = cols[x, y];
                            samples.Add(c);
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 58) dark++;
                        }
                    }
                }
                if (samples.Count * 100 < total * 40 || samples.Count == 0) continue;
                if (dark * 100 >= samples.Count * 38) {
                    dst.SetPixel(ox + 1, oy + 1, Color.FromArgb(255, 30, 32, 36));
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                Color picked = samples[samples.Count / 2];
                if (IsMagentaFringe(picked)) picked = Color.FromArgb(255, 30, 32, 36);
                dst.SetPixel(ox + 1, oy + 1, Color.FromArgb(255, picked.R, picked.G, picked.B));
            }
        }
        return dst;
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$outDir = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\terrain"

$atlas = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "raw_terrain_atlas_1797787575933.jpg"))
$hw = [int]($atlas.Width / 2)
$hh = [int]($atlas.Height / 2)
$inset = 8 # avoid seam bleed between quadrants!

$qw = $hw - ($inset * 2); $qh = $hh - ($inset * 2)
$x2 = $hw + $inset; $y2 = $hh + $inset
$grass  = [TerrainProcessor]::DownscaleTile($atlas, (New-Object System.Drawing.Rectangle($inset, $inset, $qw, $qh)), 144, 144)
$dirt   = [TerrainProcessor]::DownscaleTile($atlas, (New-Object System.Drawing.Rectangle($x2, $inset, $qw, $qh)), 144, 144)
$cobble = [TerrainProcessor]::DownscaleTile($atlas, (New-Object System.Drawing.Rectangle($inset, $y2, $qw, $qh)), 144, 72)
$wall   = [TerrainProcessor]::DownscaleTile($atlas, (New-Object System.Drawing.Rectangle($x2, $y2, $qw, $qh)), 128, 128)

$grass.Save((Join-Path $outDir "grass.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$dirt.Save((Join-Path $outDir "dirt.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$cobble.Save((Join-Path $outDir "cobble.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$wall.Save((Join-Path $outDir "stone_wall.png"), [System.Drawing.Imaging.ImageFormat]::Png)

$stairsRaw = [System.Drawing.Bitmap]::FromFile((Join-Path $artDir "raw_stairs_sw_1797787569653.jpg"))
# 2-tile-wide staircase at 48x24 grid => 86px crisp horizontal width!
$stairs = [TerrainProcessor]::ProcessStairs($stairsRaw, 68)
$stairs.Save((Join-Path $outDir "stairs_sw.png"), [System.Drawing.Imaging.ImageFormat]::Png)

Write-Host "Saved grass.png (144x144), dirt.png (144x144), cobble.png (144x72), stone_wall.png (128x128), stairs_sw.png ($($stairs.Width)x$($stairs.Height))"

$atlas.Dispose(); $grass.Dispose(); $dirt.Dispose(); $cobble.Dispose(); $wall.Dispose(); $stairsRaw.Dispose(); $stairs.Dispose()


