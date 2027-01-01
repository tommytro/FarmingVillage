Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class HeroLocomotionProcessor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }

    static Color[] BuildPalette(Bitmap refSe, Bitmap refNe) {
        HashSet<int> seen = new HashSet<int>();
        List<Color> list = new List<Color>();

        // 1. Add every exact opaque color from our locked hero_se.png & hero_ne.png so idle <-> walk/run match 100%!
        Bitmap[] refs = { refSe, refNe };
        foreach (Bitmap r in refs) {
            for (int y = 0; y < r.Height; y++) {
                for (int x = 0; x < r.Width; x++) {
                    Color c = r.GetPixel(x, y);
                    if (c.A >= 128) {
                        int key = (c.R << 16) | (c.G << 8) | c.B;
                        if (seen.Add(key)) list.Add(Color.FromArgb(255, c.R, c.G, c.B));
                    }
                }
            }
        }

        // 2. Also ensure locked Clear-Sky Highland 40 base tones are present
        string[] extra = {
            "#1E2024", "#34363C", "#585856", "#F5F2E0",
            "#4A4D50", "#6E706C", "#9E9C8E", "#CFCBB6", "#ECEAD8",
            "#3A2522", "#5C3C32", "#805744", "#A87B5E",
            "#542826", "#843E34", "#B45E4A", "#D6886E",
            "#2A4C72", "#4678A8", "#F9C792", "#E6AC7E", "#C48A62", "#7A452C", "#221D20"
        };
        foreach (string h in extra) {
            Color c = Hex(h);
            int key = (c.R << 16) | (c.G << 8) | c.B;
            if (seen.Add(key)) list.Add(Color.FromArgb(255, c.R, c.G, c.B));
        }
        return list.ToArray();
    }

    static Color SnapPalette(Color c, Color[] pal) {
        int bestIdx = 0;
        long bestDist = long.MaxValue;
        int r1 = c.R, g1 = c.G, b1 = c.B;
        for (int i = 0; i < pal.Length; i++) {
            Color p = pal[i];
            long dr = r1 - p.R, dg = g1 - p.G, db = b1 - p.B;
            long rMean = (r1 + p.R) / 2;
            long dist = (((512 + rMean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rMean) * db * db) >> 8);
            if (dist < bestDist) { bestDist = dist; bestIdx = i; }
        }
        return pal[bestIdx];
    }

    static bool IsMagentaBg(Color c) {
        return (c.R >= 145 && c.B >= 135 && c.G <= 135 && (c.R - c.G) >= 48 && (c.B - c.G) >= 45);
    }

    static bool IsMagentaHalo(Color c) {
        return (c.R > c.G + 20 && c.B > c.G + 16 && c.R >= 82 && c.B >= 78);
    }

    static Bitmap ExtractCell(Bitmap sheet, Rectangle rect) {
        int w = rect.Width, h = rect.Height;
        bool[,] bg = new bool[w, h];
        Queue<int> q = new Queue<int>();

        Action<int, int> enq = (x, y) => {
            if (x < 0 || y < 0 || x >= w || y >= h || bg[x, y]) return;
            Color c = sheet.GetPixel(rect.X + x, rect.Y + y);
            if (IsMagentaBg(c)) {
                bg[x, y] = true;
                q.Enqueue(y * w + x);
            }
        };

        for (int x = 0; x < w; x++) { enq(x, 0); enq(x, h - 1); }
        for (int y = 0; y < h; y++) { enq(0, y); enq(w - 1, y); }
        while (q.Count > 0) {
            int idx = q.Dequeue();
            int cx = idx % w, cy = idx / w;
            enq(cx - 1, cy); enq(cx + 1, cy);
            enq(cx, cy - 1); enq(cx, cy + 1);
        }

        // Remove trapped interior magenta holes (e.g. between arm & torso or between legs!)
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (!bg[x, y] && IsMagentaBg(sheet.GetPixel(rect.X + x, rect.Y + y))) {
                    bg[x, y] = true;
                }
            }
        }

        // Multi-pass JPEG magenta fringe stripping
        for (int pass = 0; pass < 3; pass++) {
            bool[,] nextBg = (bool[,])bg.Clone();
            for (int y = 1; y < h - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    if (bg[x, y]) continue;
                    bool touches = bg[x - 1, y] || bg[x + 1, y] || bg[x, y - 1] || bg[x, y + 1];
                    if (touches && IsMagentaHalo(sheet.GetPixel(rect.X + x, rect.Y + y))) {
                        nextBg[x, y] = true;
                    }
                }
            }
            bg = nextBg;
        }

        // Isolate single largest connected component (zero stray speckles!)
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
                    int[] dxs = { -1, 1, 0, 0, -1, 1, -1, 1 };
                    int[] dys = { 0, 0, -1, 1, -1, -1, 1, 1 };
                    for (int k = 0; k < 8; k++) {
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
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (comp[x, y] == bestCid) {
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (x > maxX) maxX = x;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < minX || maxY < minY) return new Bitmap(1, 1, PixelFormat.Format32bppArgb);
        int cw = maxX - minX + 1, ch = maxY - minY + 1;
        Bitmap cropped = new Bitmap(cw, ch, PixelFormat.Format32bppArgb);
        for (int y = 0; y < ch; y++) {
            for (int x = 0; x < cw; x++) {
                if (comp[minX + x, minY + y] == bestCid) {
                    Color c = sheet.GetPixel(rect.X + minX + x, rect.Y + minY + y);
                    if (IsMagentaHalo(c)) c = Color.FromArgb(255, 30, 32, 36);
                    cropped.SetPixel(x, y, Color.FromArgb(255, c.R, c.G, c.B));
                }
            }
        }
        return cropped;
    }

    static Bitmap DownscaleQuantize(Bitmap src, int targetH, Color[] pal) {
        double scale = (double)targetH / src.Height;
        int targetW = Math.Max(1, (int)Math.Round(src.Width * scale));
        Bitmap dst = new Bitmap(targetW, targetH, PixelFormat.Format32bppArgb);

        for (int oy = 0; oy < targetH; oy++) {
            int iy0 = Math.Max(0, (int)Math.Floor(oy / scale));
            int iy1 = Math.Min(src.Height, Math.Max(iy0 + 1, (int)Math.Ceiling((oy + 1) / scale)));
            for (int ox = 0; ox < targetW; ox++) {
                int ix0 = Math.Max(0, (int)Math.Floor(ox / scale));
                int ix1 = Math.Min(src.Width, Math.Max(ix0 + 1, (int)Math.Ceiling((ox + 1) / scale)));

                int total = 0, op = 0, dark = 0;
                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++) {
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        Color c = src.GetPixel(x, y);
                        if (c.A >= 128) {
                            op++;
                            samples.Add(c);
                            double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
                            if (lum < 52) dark++;
                        }
                    }
                }
                if (op * 100 < total * 42 || samples.Count == 0) continue;

                // Preserve crisp 1px dark outer outlines without over-thickening tiny interior dot eyes!
                if (dark * 100 >= samples.Count * 50) {
                    dst.SetPixel(ox, oy, Color.FromArgb(255, 30, 32, 36));
                    continue;
                }

                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                Color mid = samples[samples.Count / 2];
                if (IsMagentaHalo(mid)) mid = Color.FromArgb(255, 30, 32, 36);
                dst.SetPixel(ox, oy, SnapPalette(mid, pal));
            }
        }
        return dst;
    }

    static Bitmap PlaceInCell64(Bitmap frame, int feetY) {
        Bitmap cell = new Bitmap(64, 64, PixelFormat.Format32bppArgb);
        // Compute horizontal center-of-mass of the UPPER HALF (head + torso) so strides NEVER wobble!
        double sumX = 0, cnt = 0;
        int upperEnd = Math.Max(1, (int)(frame.Height * 0.55));
        for (int y = 0; y < upperEnd; y++) {
            for (int x = 0; x < frame.Width; x++) {
                if (frame.GetPixel(x, y).A >= 128) { sumX += x; cnt++; }
            }
        }
        double cx = cnt > 0 ? sumX / cnt : frame.Width * 0.5;
        int ox = (int)Math.Round(32.0 - cx);
        int oy = feetY - frame.Height + 1;

        for (int y = 0; y < frame.Height; y++) {
            for (int x = 0; x < frame.Width; x++) {
                Color c = frame.GetPixel(x, y);
                if (c.A < 128) continue;
                int dx = ox + x, dy = oy + y;
                if (dx >= 0 && dy >= 0 && dx < 64 && dy < 64) {
                    cell.SetPixel(dx, dy, c);
                }
            }
        }
        return cell;
    }

    public static Bitmap[] ProcessSheet(string path, int cols, int rows, int[] heights, int[] feetYs, string refSePath, string refNePath) {
        using (Bitmap refSe = new Bitmap(refSePath))
        using (Bitmap refNe = new Bitmap(refNePath))
        using (Bitmap sheet = new Bitmap(path)) {
            Color[] pal = BuildPalette(refSe, refNe);
            Bitmap[] outFrames = new Bitmap[cols * rows];
            int cellW = sheet.Width / cols;
            int cellH = sheet.Height / rows;

            for (int r = 0; r < rows; r++) {
                for (int c = 0; c < cols; c++) {
                    int idx = r * cols + c;
                    Rectangle rect = new Rectangle(c * cellW, r * cellH, cellW, cellH);
                    // Clamp rightmost/bottommost cell to exact image edge
                    if (c == cols - 1) rect.Width = sheet.Width - rect.X;
                    if (r == rows - 1) rect.Height = sheet.Height - rect.Y;
                    using (Bitmap raw = ExtractCell(sheet, rect))
                    using (Bitmap scaled = DownscaleQuantize(raw, heights[idx], pal)) {
                        outFrames[idx] = PlaceInCell64(scaled, feetYs[idx]);
                    }
                }
            }
            return outFrames;
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$brainDir = "C:\Users\tocot\.gemini\antigravity\brain\e5638622-9e87-491d-9f4e-c1572179132b"
$spriteDir = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites"
$refSe = Join-Path $spriteDir "hero_se.png"
$refNe = Join-Path $spriteDir "hero_ne.png"

function SaveStrip($frames, $outName) {
    $strip = New-Object System.Drawing.Bitmap(($frames.Length * 64), 64, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($strip)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
    for ($i = 0; $i -lt $frames.Length; $i++) {
        $g.DrawImage($frames[$i], $i * 64, 0, 64, 64)
    }
    $outPath = Join-Path $spriteDir $outName
    $strip.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("Saved strip {0} ({1}x{2})" -f $outName, $strip.Width, $strip.Height)
    $g.Dispose()
    $strip.Dispose()
}

# Subtle organic bounce heights & foot baselines matched to 50px upright hero (feet at y=58)
# Dodge lunge frame 2 uses a smaller vertical height (38px) so the horizontal head stays exact 1:1 scale!
$walkSe = [HeroLocomotionProcessor]::ProcessSheet("$brainDir\raw_hero_walk_se_1798830254692.jpg", 4, 2, @(50,49,50,50, 50,49,50,50), @(58,58,58,57, 58,58,58,57), $refSe, $refNe)
$walkNe = [HeroLocomotionProcessor]::ProcessSheet("$brainDir\raw_hero_walk_ne_1798830272374.jpg", 4, 2, @(50,49,50,50, 50,49,50,50), @(58,58,58,57, 58,58,58,57), $refSe, $refNe)
$runSe  = [HeroLocomotionProcessor]::ProcessSheet("$brainDir\raw_hero_run_se_1798830238319.jpg",  3, 2, @(49,49,49, 49,49,49),          @(58,58,56, 58,58,56),          $refSe, $refNe)
$runNe  = [HeroLocomotionProcessor]::ProcessSheet("$brainDir\raw_hero_run_ne_1798830294446.jpg",  3, 2, @(49,49,49, 49,49,49),          @(58,58,56, 58,58,56),          $refSe, $refNe)
$dodgeSe = [HeroLocomotionProcessor]::ProcessSheet("$brainDir\raw_hero_dodge_se_v2_1798830269847.jpg", 2, 2, @(44,38,44,47), @(58,55,56,58), $refSe, $refNe)
$dodgeNe = [HeroLocomotionProcessor]::ProcessSheet("$brainDir\raw_hero_dodge_ne_v3_1798830274295.jpg", 2, 2, @(44,44,44,47), @(58,56,56,58), $refSe, $refNe)

SaveStrip $walkSe "hero_walk_se.png"
SaveStrip $walkNe "hero_walk_ne.png"
SaveStrip $runSe  "hero_run_se.png"
SaveStrip $runNe  "hero_run_ne.png"
SaveStrip $dodgeSe "hero_dodge_se.png"
SaveStrip $dodgeNe "hero_dodge_ne.png"

# Build 2x Side-by-Side Concept Match QA Sheet (reference hero_se/hero_ne in column 0!)
$scale = 2
$cell = 64 * $scale
$qaW = 9 * $cell
$qaH = 6 * $cell
$qa = New-Object System.Drawing.Bitmap($qaW, $qaH)
$qg = [System.Drawing.Graphics]::FromImage($qa)
$qg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half

$b1 = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#D8CCA4"))
$b2 = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#C8BC96"))
$bRef = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#98C462"))
$linePen = New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml("#7E644C"), 1)

$seImg = [System.Drawing.Bitmap]::FromFile($refSe)
$neImg = [System.Drawing.Bitmap]::FromFile($refNe)
$allRows = @(
    @{ ref = $seImg; frames = $walkSe },
    @{ ref = $neImg; frames = $walkNe },
    @{ ref = $seImg; frames = $runSe },
    @{ ref = $neImg; frames = $runNe },
    @{ ref = $seImg; frames = $dodgeSe },
    @{ ref = $neImg; frames = $dodgeNe }
)

for ($r = 0; $r -lt $allRows.Length; $r++) {
    $ry = $r * $cell
    $qg.FillRectangle($bRef, 0, $ry, $cell, $cell)
    $qg.DrawImage($allRows[$r].ref, 0, $ry, $cell, $cell)
    $fs = $allRows[$r].frames
    for ($c = 0; $c -lt 8; $c++) {
        $cx = ($c + 1) * $cell
        $qg.FillRectangle($(if ((($r + $c) % 2) -eq 0) { $b1 } else { $b2 }), $cx, $ry, $cell, $cell)
        if ($c -lt $fs.Length) {
            $qg.DrawImage($fs[$c], $cx, $ry, $cell, $cell)
        }
    }
    $qg.DrawLine($linePen, 0, $ry + 58 * $scale, $qaW, $ry + 58 * $scale)
}

$qaPath = "$brainDir\hero_locomotion_qa_sheet.png"
$qa.Save($qaPath, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Saved QA sheet: $qaPath ($qaW x $qaH)"

$seImg.Dispose(); $neImg.Dispose(); $qg.Dispose(); $qa.Dispose()
foreach ($set in @($walkSe,$walkNe,$runSe,$runNe,$dodgeSe,$dodgeNe)) { foreach ($f in $set) { $f.Dispose() } }
