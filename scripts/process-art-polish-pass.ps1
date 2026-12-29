Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

public static class ArtPolishProcessor {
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
        return (c.R > 140 && c.B > 130 && c.G < 138 && (c.R - c.G) > 45 && (c.B - c.G) > 40);
    }

    static bool IsMagentaHalo(Color c, bool aggressiveGlow) {
        if (c.R > c.G + 18 && c.B > c.G + 14 && c.R > 86 && c.B > 80) return true;
        if (aggressiveGlow && c.R > 150 && c.B > 90 && c.G < 150 && c.B > c.G) return true;
        return false;
    }

    public static Bitmap ExtractLargestComponent(Bitmap sheet, double fx0, double fy0, double fx1, double fy1, bool stripInteriorMagenta, bool aggressiveGlow) {
        int x0 = Math.Max(0, (int)Math.Round(sheet.Width * fx0));
        int y0 = Math.Max(0, (int)Math.Round(sheet.Height * fy0));
        int x1 = Math.Min(sheet.Width, (int)Math.Round(sheet.Width * fx1));
        int y1 = Math.Min(sheet.Height, (int)Math.Round(sheet.Height * fy1));
        int w = Math.Max(1, x1 - x0);
        int h = Math.Max(1, y1 - y0);

        bool[,] bg = new bool[w, h];
        Queue<int> q = new Queue<int>();
        Action<int, int> tryEnq = (x, y) => {
            if (x < 0 || y < 0 || x >= w || y >= h || bg[x, y]) return;
            Color c = sheet.GetPixel(x0 + x, y0 + y);
            if (IsMagentaKey(c) || (aggressiveGlow && c.R > 160 && c.B > 110 && c.G < 165 && (c.R - c.G) > 28 && (c.B - c.G) > 15)) {
                bg[x, y] = true;
                q.Enqueue(y * w + x);
            }
        };
        for (int x = 0; x < w; x++) { tryEnq(x, 0); tryEnq(x, h - 1); }
        for (int y = 0; y < h; y++) { tryEnq(0, y); tryEnq(w - 1, y); }
        while (q.Count > 0) {
            int idx = q.Dequeue();
            int cx = idx % w, cy = idx / w;
            tryEnq(cx - 1, cy); tryEnq(cx + 1, cy);
            tryEnq(cx, cy - 1); tryEnq(cx, cy + 1);
        }

        if (stripInteriorMagenta) {
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                    if (!bg[x, y] && IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y)))
                        bg[x, y] = true;
        }

        int passes = aggressiveGlow ? 4 : 2;
        for (int pass = 0; pass < passes; pass++) {
            bool[,] bg2 = (bool[,])bg.Clone();
            for (int y = 1; y < h - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    if (bg[x, y]) continue;
                    bool touches = bg[x - 1, y] || bg[x + 1, y] || bg[x, y - 1] || bg[x, y + 1];
                    if (touches && IsMagentaHalo(sheet.GetPixel(x0 + x, y0 + y), aggressiveGlow))
                        bg2[x, y] = true;
                }
            }
            bg = bg2;
        }

        // Keep single largest connected component so zero stray fragments survive!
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

    public static Bitmap DownscaleQuantize(Bitmap src, int dw, int dh, bool crispOutlines, bool preserveEdgeColor) {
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
                        if (c.A > 128 && !IsMagentaKey(c)) {
                            samples.Add(c);
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 58) dark++;
                        }
                    }
                }
                int minCov = crispOutlines ? 28 : 38;
                if (samples.Count == 0 || samples.Count * 100 < total * minCov) continue;
                if (!preserveEdgeColor && dark * 100 >= samples.Count * (crispOutlines ? 34 : 44)) {
                    dst.SetPixel(ox, oy, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox, oy, SnapPalette(samples[samples.Count / 2]));
            }
        }
        return dst;
    }

    public static Bitmap FitMaxBox(Bitmap src, int maxW, int maxH, bool crispOutlines) {
        double scale = Math.Min((double)maxW / src.Width, (double)maxH / src.Height);
        int dw = Math.Max(1, (int)Math.Round(src.Width * scale));
        int dh = Math.Max(1, (int)Math.Round(src.Height * scale));
        return DownscaleQuantize(src, dw, dh, crispOutlines, false);
    }

    public static Bitmap FitHeight(Bitmap src, int targetH, bool crispOutlines) {
        int dw = Math.Max(1, (int)Math.Round((double)src.Width * targetH / Math.Max(1, src.Height)));
        return DownscaleQuantize(src, dw, targetH, crispOutlines, false);
    }

    public static Bitmap FitIntoCell(Bitmap src, int cellW, int cellH, int maxW, int maxH, bool alignBottom, bool crispOutlines) {
        Bitmap q = FitMaxBox(src, maxW, maxH, crispOutlines);
        Bitmap cell = new Bitmap(cellW, cellH, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(cell)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            int px = (cellW - q.Width) / 2;
            int py = alignBottom ? (cellH - q.Height - 1) : (cellH - q.Height) / 2;
            g.DrawImage(q, Math.Max(0, px), Math.Max(0, py), q.Width, q.Height);
        }
        q.Dispose();
        return cell;
    }

    // Recolor Teenager Boy NE's dark slate-charcoal vest to match Adult Male & Teen Boy SE's warm brick-terracotta tunic!
    public static Bitmap RemapDarkVestToTerracotta(Bitmap src) {
        Bitmap copy = (Bitmap)src.Clone();
        int w = copy.Width, h = copy.Height;
        int y0 = (int)(h * 0.43);
        int y1 = (int)(h * 0.71);
        for (int y = y0; y <= y1; y++) {
            for (int x = (int)(w * 0.16); x <= (int)(w * 0.78); x++) {
                Color c = copy.GetPixel(x, y);
                if (c.A < 128) continue;
                int lum = (int)(0.299 * c.R + 0.587 * c.G + 0.114 * c.B);
                // Only target neutral dark charcoal vest tones (#34363C, #4A4D50, #585856), preserving Ink outline, cream sleeves & warm belt!
                bool isNeutralVest = Math.Abs(c.R - c.G) < 12 && Math.Abs(c.G - c.B) < 14 && lum >= 46 && lum <= 96;
                if (isNeutralVest) {
                    copy.SetPixel(x, y, lum < 64 ? Hex("#843E34") : Hex("#B45E4A"));
                }
            }
        }
        return copy;
    }

    // Strip tiny disconnected floating pixels (< minCount px) from an existing PNG (e.g., trade_ship_se.png rigging speck)
    public static int CleanStrayComponents(string path, int minCount) {
        Bitmap src;
        using (Bitmap orig = new Bitmap(path)) src = new Bitmap(orig);
        int w = src.Width, h = src.Height;
        int[,] comp = new int[w, h];
        int cid = 0, removed = 0;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (src.GetPixel(x, y).A < 128 || comp[x, y] != 0) continue;
                cid++;
                List<int> pts = new List<int>();
                Queue<int> q = new Queue<int>();
                comp[x, y] = cid;
                q.Enqueue(y * w + x);
                while (q.Count > 0) {
                    int idx = q.Dequeue();
                    pts.Add(idx);
                    int cx = idx % w, cy = idx / w;
                    for (int dy = -1; dy <= 1; dy++) {
                        for (int dx = -1; dx <= 1; dx++) {
                            if (dx == 0 && dy == 0) continue;
                            int nx = cx + dx, ny = cy + dy;
                            if (nx >= 0 && ny >= 0 && nx < w && ny < h && src.GetPixel(nx, ny).A >= 128 && comp[nx, ny] == 0) {
                                comp[nx, ny] = cid;
                                q.Enqueue(ny * w + nx);
                            }
                        }
                    }
                }
                if (pts.Count < minCount) {
                    foreach (int idx in pts) src.SetPixel(idx % w, idx / w, Color.Transparent);
                    removed += pts.Count;
                }
            }
        }
        src.Save(path, ImageFormat.Png);
        src.Dispose();
        return removed;
    }

    // Detect glowing amber window / lantern clusters inside a Tier 2 building PNG for pixel-accurate dusk glows!
    public static void ReportAmberGlows(string label, string pngPath) {
        using (Bitmap b = new Bitmap(pngPath)) {
            int w = b.Width, h = b.Height;
            bool[,] hit = new bool[w, h];
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < w; x++) {
                    Color c = b.GetPixel(x, y);
                    if (c.A < 128) continue;
                    // Match Hearth Amber (#BD7E26 / #EAB444 / #F6D878)
                    if ((c.R == 0xEA && c.G == 0xB4 && c.B == 0x44) || (c.R == 0xF6 && c.G == 0xD8 && c.B == 0x78)) {
                        hit[x, y] = true;
                    }
                }
            }
            bool[,] vis = new bool[w, h];
            Console.WriteLine("=== AMBER GLOWS: " + label + " (" + w + "x" + h + ") ===");
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < w; x++) {
                    if (!hit[x, y] || vis[x, y]) continue;
                    int sumX = 0, sumY = 0, cnt = 0, minX = x, maxX = x, minY = y, maxY = y;
                    Queue<int> q = new Queue<int>();
                    vis[x, y] = true; q.Enqueue(y * w + x);
                    while (q.Count > 0) {
                        int idx = q.Dequeue();
                        int cx = idx % w, cy = idx / w;
                        sumX += cx; sumY += cy; cnt++;
                        if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
                        if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
                        for (int dy = -2; dy <= 2; dy++) {
                            for (int dx = -2; dx <= 2; dx++) {
                                int nx = cx + dx, ny = cy + dy;
                                if (nx >= 0 && ny >= 0 && nx < w && ny < h && hit[nx, ny] && !vis[nx, ny]) {
                                    vis[nx, ny] = true; q.Enqueue(ny * w + nx);
                                }
                            }
                        }
                    }
                    if (cnt >= 10) {
                        Console.WriteLine("  center=(" + (sumX / cnt) + ", " + (sumY / cnt) + ") box=[" + minX + ".." + maxX + ", " + minY + ".." + maxY + "] px=" + cnt);
                    }
                }
            }
        }
    }

    public static void BuildQaSheet(string title, string conceptPath, string heroPath, string[] paths, string[] labels, int scale, string outPath) {
        int cols = Math.Min(5, paths.Length);
        int rows = (int)Math.Ceiling((double)paths.Length / cols);
        int cellW = scale == 1 ? 260 : 140;
        int cellH = scale == 1 ? 280 : 128;
        int leftW = 210;
        int w = leftW + cols * cellW + 20;
        int h = Math.Max(310, 58 + rows * cellH);
        using (Bitmap qa = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(qa)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
            g.Clear(Hex("#1E2024"));
            using (Font tf = new Font("Consolas", 11, FontStyle.Bold))
            using (Font lf = new Font("Consolas", 8, FontStyle.Bold))
            using (Brush ivory = new SolidBrush(Hex("#F5F2E0")))
            using (Brush meadow = new SolidBrush(Hex("#72A44C"))) {
                g.DrawString(title, tf, ivory, 14, 10);
                if (File.Exists(conceptPath)) {
                    using (Bitmap c = new Bitmap(conceptPath)) g.DrawImage(c, new Rectangle(12, 42, 186, 112));
                    g.DrawString("palette_h2_clear_highland", lf, ivory, 12, 158);
                }
                if (File.Exists(heroPath)) {
                    g.FillRectangle(meadow, 12, 180, 186, 110);
                    using (Bitmap hero = new Bitmap(heroPath)) {
                        int hw = hero.Width * Math.Min(2, scale), hh = hero.Height * Math.Min(2, scale);
                        g.DrawImage(hero, new Rectangle(105 - hw / 2, 274 - Math.Min(hh, 90), Math.Min(hw, 170), Math.Min(hh, 90)));
                    }
                    g.DrawString("Hero ref", lf, ivory, 12, 294);
                }
                g.FillRectangle(meadow, leftW, 42, cols * cellW, rows * cellH);
                for (int i = 0; i < paths.Length; i++) {
                    int col = i % cols, row = i / cols;
                    int cx = leftW + col * cellW + cellW / 2;
                    int by = 42 + (row + 1) * cellH - 22;
                    if (File.Exists(paths[i])) {
                        using (Bitmap sp = new Bitmap(paths[i])) {
                            int sw = sp.Width * scale, sh = sp.Height * scale;
                            g.DrawImage(sp, new Rectangle(cx - sw / 2, by - sh, sw, sh));
                            if (scale == 1 && File.Exists(heroPath)) {
                                using (Bitmap hero = new Bitmap(heroPath)) {
                                    g.DrawImage(hero, new Rectangle(cx - sw / 2 - 28, by - hero.Height + 6, hero.Width, hero.Height));
                                }
                            }
                            g.DrawString(labels[i] + " (" + sp.Width + "x" + sp.Height + ")", lf, ivory, leftW + col * cellW + 6, by + 4);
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
$art  = "C:\Users\tocot\.gemini\antigravity\brain\1dd56a1b-a171-4923-b8a3-37e0d2d5eafe"
$scr  = "$art\scratch"
New-Item -ItemType Directory -Force -Path $scr | Out-Null

$spr  = "$root\public\assets\sprites"
$ico  = "$root\public\assets\icons"
$concept = "$root\docs\concept-art\palettes\palette_h2_clear_highland.jpg"
$hero = "$spr\hero_se.png"

# --- Clean stray disconnected pixels off trade_ship_se.png ---
$removed = [ArtPolishProcessor]::CleanStrayComponents("$spr\trade_ship_se.png", 35)
Write-Host "Cleaned $removed stray disconnected pixels from trade_ship_se.png"

# --- 1A: Cave Slime SE/NE, Bandit Scout SE/NE, Reinforced Rod & Rowboat Icons ---
$s1a = New-Object System.Drawing.Bitmap "$art\raw_art_fixes_1a_1798568921953.jpg"
@(
    @{ name="enemy_slime_se.png";        dir=$spr; fx0=0.01; fy0=0.02; fx1=0.33; fy1=0.49; mw=34; mh=28; mode="max" },
    @{ name="enemy_slime_ne.png";        dir=$spr; fx0=0.34; fy0=0.02; fx1=0.66; fy1=0.49; mw=34; mh=28; mode="max" },
    @{ name="icon_highland_fishing_rod.png"; dir=$ico; fx0=0.65; fy0=0.00; fx1=1.00; fy1=0.52; mw=32; mh=32; mode="ico" },
    @{ name="enemy_bandit_scout_se.png"; dir=$spr; fx0=0.02; fy0=0.50; fx1=0.33; fy1=0.99; mw=38; mh=48; mode="h"   },
    @{ name="enemy_bandit_scout_ne.png"; dir=$spr; fx0=0.34; fy0=0.50; fx1=0.66; fy1=0.99; mw=38; mh=48; mode="h"   },
    @{ name="icon_wooden_rowboat.png";   dir=$ico; fx0=0.66; fy0=0.52; fx1=1.00; fy1=0.98; mw=32; mh=32; mode="ico" }
) | ForEach-Object {
    $crop = [ArtPolishProcessor]::ExtractLargestComponent($s1a, $_.fx0, $_.fy0, $_.fx1, $_.fy1, $true, $false)
    if ($_.mode -eq "ico") { $res = [ArtPolishProcessor]::FitIntoCell($crop, 32, 32, 30, 30, $false, $true) }
    elseif ($_.mode -eq "h") { $res = [ArtPolishProcessor]::FitHeight($crop, $_.mh, $true) }
    else { $res = [ArtPolishProcessor]::FitMaxBox($crop, $_.mw, $_.mh, $true) }
    $out = Join-Path $_.dir $_.name
    $res.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("1A: {0} -> {1}x{2}" -f $_.name, $res.Width, $res.Height)
    $crop.Dispose(); $res.Dispose()
}
$s1a.Dispose()

# --- 1B: Clean Sun Melon & Autumn Pumpkin Crops ---
$s1b = New-Object System.Drawing.Bitmap "$art\raw_art_fixes_1b_1798568945678.jpg"
@(
    @{ name="crop_melon_1.png";   fx0=0.02; fy0=0.04; fx1=0.31; fy1=0.49; cw=28; ch=24; mw=26; mh=22 },
    @{ name="crop_melon_2.png";   fx0=0.33; fy0=0.04; fx1=0.66; fy1=0.49; cw=36; ch=28; mw=34; mh=26 },
    @{ name="crop_melon_3.png";   fx0=0.66; fy0=0.04; fx1=0.99; fy1=0.49; cw=42; ch=32; mw=40; mh=30 },
    @{ name="crop_pumpkin_1.png"; fx0=0.02; fy0=0.51; fx1=0.31; fy1=0.98; cw=28; ch=24; mw=26; mh=22 },
    @{ name="crop_pumpkin_2.png"; fx0=0.33; fy0=0.51; fx1=0.66; fy1=0.98; cw=36; ch=28; mw=34; mh=26 },
    @{ name="crop_pumpkin_3.png"; fx0=0.66; fy0=0.51; fx1=0.99; fy1=0.98; cw=42; ch=32; mw=40; mh=30 }
) | ForEach-Object {
    $crop = [ArtPolishProcessor]::ExtractLargestComponent($s1b, $_.fx0, $_.fy0, $_.fx1, $_.fy1, $true, $false)
    $res = [ArtPolishProcessor]::FitIntoCell($crop, $_.cw, $_.ch, $_.mw, $_.mh, $true, $true)
    $res.Save((Join-Path $spr $_.name), [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("1B: {0} -> {1}x{2}" -f $_.name, $res.Width, $res.Height)
    $crop.Dispose(); $res.Dispose()
}
$s1b.Dispose()

# --- 2: Villager Life Stages (strict 1x heights, ZERO mixels!) ---
$s2 = New-Object System.Drawing.Bitmap "$art\raw_villager_stages_1798569049724.jpg"
$vCols = @(
    @{ base="villager_child_female"; fx0=0.01; fx1=0.20; h=32; remap=$false },
    @{ base="villager_child_male";   fx0=0.20; fx1=0.40; h=32; remap=$false },
    @{ base="villager_teen_female";  fx0=0.40; fx1=0.60; h=42; remap=$false },
    @{ base="villager_teen_male";    fx0=0.60; fx1=0.80; h=42; remap=$true  },
    @{ base="villager_baby";         fx0=0.80; fx1=0.99; h=22; remap=$false }
)
foreach ($vc in $vCols) {
    foreach ($row in @(@{ suf="_se.png"; fy0=0.01; fy1=0.50; isNE=$false }, @{ suf="_ne.png"; fy0=0.50; fy1=0.99; isNE=$true })) {
        $crop = [ArtPolishProcessor]::ExtractLargestComponent($s2, $vc.fx0, $row.fy0, $vc.fx1, $row.fy1, $true, $false)
        $res = [ArtPolishProcessor]::FitHeight($crop, $vc.h, $true)
        if ($vc.remap -and $row.isNE) {
            $remapped = [ArtPolishProcessor]::RemapDarkVestToTerracotta($res)
            $res.Dispose()
            $res = $remapped
        }
        $fname = $vc.base + $row.suf
        $res.Save((Join-Path $spr $fname), [System.Drawing.Imaging.ImageFormat]::Png)
        Write-Host ("S2: {0} -> {1}x{2}" -f $fname, $res.Width, $res.Height)
        $crop.Dispose(); $res.Dispose()
    }
}
$s2.Dispose()

# --- 3: Juvenile Livestock (5 species SE/NE) ---
$s3 = New-Object System.Drawing.Bitmap "$art\raw_juvenile_livestock_1798568991234.jpg"
$lCols = @(
    @{ base="animal_chicken_juv"; fx0=0.00; fx1=0.19; h=15 },
    @{ base="animal_sheep_juv";   fx0=0.19; fx1=0.40; h=21 },
    @{ base="animal_cow_juv";     fx0=0.40; fx1=0.60; h=25 },
    @{ base="animal_donkey_juv";  fx0=0.60; fx1=0.80; h=27 },
    @{ base="animal_horse_juv";   fx0=0.80; fx1=1.00; h=32 }
)
foreach ($lc in $lCols) {
    foreach ($row in @(@{ suf="_se.png"; fy0=0.01; fy1=0.50 }, @{ suf="_ne.png"; fy0=0.50; fy1=0.99 })) {
        $crop = [ArtPolishProcessor]::ExtractLargestComponent($s3, $lc.fx0, $row.fy0, $lc.fx1, $row.fy1, $true, $false)
        $res = [ArtPolishProcessor]::FitHeight($crop, $lc.h, $true)
        $fname = $lc.base + $row.suf
        $res.Save((Join-Path $spr $fname), [System.Drawing.Imaging.ImageFormat]::Png)
        Write-Host ("S3: {0} -> {1}x{2}" -f $fname, $res.Width, $res.Height)
        $crop.Dispose(); $res.Dispose()
    }
}
$s3.Dispose()

# --- 4A: Tier 2 Housing Buildings ---
$s4a = New-Object System.Drawing.Bitmap "$art\raw_tier2_housing_1798568954089.jpg"
$hSpecs = @(
    @{ name="small_house_t2.png";      fx0=0.01; fy0=0.02; fx1=0.49; fy1=0.98; mw=292; mh=286 },
    @{ name="timber_longhouse_t2.png"; fx0=0.49; fy0=0.02; fx1=0.99; fy1=0.98; mw=292; mh=272 }
)
foreach ($hs in $hSpecs) {
    $crop = [ArtPolishProcessor]::ExtractLargestComponent($s4a, $hs.fx0, $hs.fy0, $hs.fx1, $hs.fy1, $true, $false)
    $res = [ArtPolishProcessor]::FitMaxBox($crop, $hs.mw, $hs.mh, $false)
    $out = Join-Path $spr $hs.name
    $res.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("4A: {0} -> {1}x{2} (from {3}x{4})" -f $hs.name, $res.Width, $res.Height, $crop.Width, $crop.Height)
    [ArtPolishProcessor]::ReportAmberGlows($hs.name, $out)
    $crop.Dispose(); $res.Dispose()
}
$s4a.Dispose()

# --- 4B: Tier 2 Town Utility Buildings ---
$s4b = New-Object System.Drawing.Bitmap "$art\raw_tier2_utility_1798568893425.jpg"
$uSpecs = @(
    @{ name="infirmary_t2.png";      fx0=0.00; fy0=0.04; fx1=0.33; fy1=0.96; mw=284; mh=268; glow=$false },
    @{ name="livestock_barn_t2.png"; fx0=0.33; fy0=0.04; fx1=0.67; fy1=0.96; mw=278; mh=264; glow=$false },
    @{ name="lake_dock_t2.png";      fx0=0.67; fy0=0.14; fx1=1.00; fy1=0.90; mw=152; mh=118; glow=$true  }
)
foreach ($us in $uSpecs) {
    $crop = [ArtPolishProcessor]::ExtractLargestComponent($s4b, $us.fx0, $us.fy0, $us.fx1, $us.fy1, $true, $us.glow)
    $res = [ArtPolishProcessor]::FitMaxBox($crop, $us.mw, $us.mh, $false)
    $out = Join-Path $spr $us.name
    $res.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("4B: {0} -> {1}x{2} (from {3}x{4})" -f $us.name, $res.Width, $res.Height, $crop.Width, $crop.Height)
    [ArtPolishProcessor]::ReportAmberGlows($us.name, $out)
    $crop.Dispose(); $res.Dispose()
}
$s4b.Dispose()

# --- Build 1:1 / 2x Concept Match QA Sheets ---
[ArtPolishProcessor]::BuildQaSheet(
    "QA (2x) — SLIME, BANDIT SCOUT, ICONS & CLEAN CROPS",
    $concept, $hero,
    @(
        "$spr\enemy_slime_se.png", "$spr\enemy_slime_ne.png", "$spr\enemy_bandit_scout_se.png", "$spr\enemy_bandit_scout_ne.png", "$ico\icon_highland_fishing_rod.png",
        "$ico\icon_wooden_rowboat.png", "$spr\crop_melon_1.png", "$spr\crop_melon_2.png", "$spr\crop_melon_3.png", "$spr\crop_pumpkin_1.png",
        "$spr\crop_pumpkin_2.png", "$spr\crop_pumpkin_3.png"
    ),
    @(
        "Slime SE", "Slime NE", "Scout SE", "Scout NE", "Highland Rod",
        "Rowboat Ico", "Melon 1", "Melon 2", "Melon 3", "Pumpkin 1",
        "Pumpkin 2", "Pumpkin 3"
    ),
    2, "$scr\qa_fixes_and_crops.png"
)

[ArtPolishProcessor]::BuildQaSheet(
    "QA (2x) — VILLAGER LIFE STAGES & JUVENILE LIVESTOCK",
    $concept, $hero,
    @(
        "$spr\villager_child_female_se.png", "$spr\villager_child_male_se.png", "$spr\villager_teen_female_se.png", "$spr\villager_teen_male_se.png", "$spr\villager_baby_se.png",
        "$spr\villager_child_female_ne.png", "$spr\villager_child_male_ne.png", "$spr\villager_teen_female_ne.png", "$spr\villager_teen_male_ne.png", "$spr\villager_baby_ne.png",
        "$spr\animal_chicken_juv_se.png", "$spr\animal_sheep_juv_se.png", "$spr\animal_cow_juv_se.png", "$spr\animal_donkey_juv_se.png", "$spr\animal_horse_juv_se.png",
        "$spr\animal_chicken_juv_ne.png", "$spr\animal_sheep_juv_ne.png", "$spr\animal_cow_juv_ne.png", "$spr\animal_donkey_juv_ne.png", "$spr\animal_horse_juv_ne.png"
    ),
    @(
        "Child F SE", "Child M SE", "Teen F SE", "Teen M SE", "Baby SE",
        "Child F NE", "Child M NE", "Teen F NE", "Teen M NE", "Baby NE",
        "Chick SE", "Lamb SE", "Calf SE", "D.Foal SE", "H.Foal SE",
        "Chick NE", "Lamb NE", "Calf NE", "D.Foal NE", "H.Foal NE"
    ),
    2, "$scr\qa_stages_and_juveniles.png"
)

[ArtPolishProcessor]::BuildQaSheet(
    "QA (1:1 w/ Hero) — TIER 2 BUILDINGS",
    $concept, $hero,
    @(
        "$spr\small_house_t2.png", "$spr\timber_longhouse_t2.png", "$spr\infirmary_t2.png", "$spr\livestock_barn_t2.png", "$spr\lake_dock_t2.png"
    ),
    @(
        "Homestead T2", "Longhall T2", "Apothecary T2", "Grand Barn T2", "Harbor Pier T2"
    ),
    1, "$scr\qa_tier2_buildings.png"
)
