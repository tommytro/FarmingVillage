Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class BuildingAssetProcessor {
    // Locked Clear-Sky Highland 40 Master Palette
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

    public static Color SnapPalette(Color c) {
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

    public static Bitmap ExtractSprite(Bitmap src, Rectangle cropRect, int targetH, int pad) {
        int w = cropRect.Width, h = cropRect.Height;
        bool[,] opaque = new bool[w, h];
        Color[,] cols = new Color[w, h];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++) {
                Color c = src.GetPixel(cropRect.X + x, cropRect.Y + y);
                cols[x, y] = c;
                opaque[x, y] = !IsMagentaKey(c);
            }

        bool[,] cleaned = (bool[,])opaque.Clone();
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
            }
        }

        // Remove tiny stray specks & find tight bounding box
        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 1; y < h - 1; y++) {
            for (int x = 1; x < w - 1; x++) {
                if (!cleaned[x, y]) continue;
                int n = 0;
                for (int dy = -1; dy <= 1; dy++)
                    for (int dx = -1; dx <= 1; dx++)
                        if ((dx != 0 || dy != 0) && cleaned[x + dx, y + dy]) n++;
                if (n <= 1) cleaned[x, y] = false;
            }
        }
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (cleaned[x, y]) {
                    if (x < minX) minX = x; if (y < minY) minY = y;
                    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
                }

        int cw = Math.Max(1, maxX - minX + 1), ch = Math.Max(1, maxY - minY + 1);
        double scale = (double)targetH / ch;
        int tw = Math.Max(1, (int)Math.Round(cw * scale));
        int th = targetH;

        Bitmap dst = new Bitmap(tw + pad * 2, th + pad * 2, PixelFormat.Format32bppArgb);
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
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 56) dark++;
                        }
                    }
                if (samples.Count * 100 < total * 34 || samples.Count == 0) continue;
                if (dark * 100 >= samples.Count * 36) {
                    dst.SetPixel(ox + pad, oy + pad, Color.FromArgb(255, 30, 32, 36));
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                Color picked = samples[samples.Count / 2];
                if (IsMagentaFringe(picked)) picked = Color.FromArgb(255, 30, 32, 36);
                dst.SetPixel(ox + pad, oy + pad, SnapPalette(Color.FromArgb(255, picked.R, picked.G, picked.B)));
            }
        }
        return dst;
    }

    public static Bitmap ExtractIcon(Bitmap src, Rectangle cropRect, int cellSize) {
        Bitmap tmp = ExtractSprite(src, cropRect, cellSize - 2, 0);
        if (tmp.Width > cellSize - 2) {
            int newH = Math.Max(1, (int)Math.Round((double)tmp.Height * (cellSize - 2) / tmp.Width));
            tmp.Dispose();
            tmp = ExtractSprite(src, cropRect, newH, 0);
        }
        Bitmap dst = new Bitmap(cellSize, cellSize, PixelFormat.Format32bppArgb);
        int ox = (cellSize - tmp.Width) / 2;
        int oy = (cellSize - tmp.Height) / 2;
        using (Graphics g = Graphics.FromImage(dst)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            g.DrawImage(tmp, ox, oy, tmp.Width, tmp.Height);
        }
        tmp.Dispose();
        return dst;
    }

    public static Bitmap DrawRulerOverlay(Bitmap sprite, int scale) {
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

$sheetPath = Join-Path $artDir "large_tent_and_construction_sheet_1797878061253.jpg"
$src = [System.Drawing.Bitmap]::FromFile($sheetPath)
$hw = [int]($src.Width / 2)
$hh = [int]($src.Height / 2)

# Extract & palette-lock all 4 assets cleanly
$bLargeTent  = [BuildingAssetProcessor]::ExtractSprite($src, [System.Drawing.Rectangle]::new(0, 0, $hw, $hh), 120, 1)
$bLargeInt   = [BuildingAssetProcessor]::ExtractSprite($src, [System.Drawing.Rectangle]::new($hw, 0, $hw, $hh), 246, 1)
$bScaffold   = [BuildingAssetProcessor]::ExtractSprite($src, [System.Drawing.Rectangle]::new(0, $hh, $hw, $hh), 124, 1)
$bIconHammer = [BuildingAssetProcessor]::ExtractIcon($src,   [System.Drawing.Rectangle]::new($hw, $hh, $hw, $hh), 24)
$src.Dispose()

$bLargeTent.Save((Join-Path $root "public\assets\sprites\large_tent.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$bLargeInt.Save((Join-Path $root "public\assets\interiors\large_tent_interior.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$bScaffold.Save((Join-Path $root "public\assets\sprites\construction_scaffolding.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$bIconHammer.Save((Join-Path $root "public\assets\icons\icon_hammer.png"), [System.Drawing.Imaging.ImageFormat]::Png)

Write-Host ("Saved large_tent.png ({0}x{1})" -f $bLargeTent.Width, $bLargeTent.Height)
Write-Host ("Saved large_tent_interior.png ({0}x{1})" -f $bLargeInt.Width, $bLargeInt.Height)
Write-Host ("Saved construction_scaffolding.png ({0}x{1})" -f $bScaffold.Width, $bScaffold.Height)
Write-Host ("Saved icon_hammer.png ({0}x{1})" -f $bIconHammer.Width, $bIconHammer.Height)

# Save exact pixel rulers for pixel-accurate hitboxes, lantern glow socket & interior floor walls!
$rLargeTent = [BuildingAssetProcessor]::DrawRulerOverlay($bLargeTent, 3)
$rLargeTent.Save((Join-Path $scratchDir "large_tent_ruler.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$rLargeTent.Dispose()

$rLargeInt = [BuildingAssetProcessor]::DrawRulerOverlay($bLargeInt, 2)
$rLargeInt.Save((Join-Path $scratchDir "large_tent_interior_ruler.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$rLargeInt.Dispose()

$rScaffold = [BuildingAssetProcessor]::DrawRulerOverlay($bScaffold, 3)
$rScaffold.Save((Join-Path $scratchDir "scaffolding_ruler.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$rScaffold.Dispose()

# MANDATORY 1:1 SIDE-BY-SIDE CONCEPT MATCH QA SHEET (Guardrail #4!)
$conceptRaw = [System.Drawing.Bitmap]::FromFile((Join-Path $root "docs\concept-art\palettes\palette_h2_clear_highland.jpg"))
$concept1x = New-Object System.Drawing.Bitmap(672, 378)
$cg = [System.Drawing.Graphics]::FromImage($concept1x)
$cg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$cg.DrawImage($conceptRaw, 0, 0, 672, 378)
$cg.Dispose(); $conceptRaw.Dispose()

$tGrass    = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\terrain\forest_grass.png"))
$sCampTent = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\camp_tent.png"))
$sHero     = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\hero_se.png"))
$bIconAxe  = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\icons\icon_axe.png"))
$bIconPick = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\icons\icon_pickaxe.png"))

$qa1x = New-Object System.Drawing.Bitmap(564, 260)
$qg = [System.Drawing.Graphics]::FromImage($qa1x)
$qg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half

# Left: 1x concept art reference crop
$qg.DrawImage($concept1x, [System.Drawing.Rectangle]::new(0, 0, 220, 260), [System.Drawing.Rectangle]::new(180, 75, 220, 260), [System.Drawing.GraphicsUnit]::Pixel)
$divBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#1E2024"))
$qg.FillRectangle($divBrush, 220, 0, 4, 260)
$divBrush.Dispose()

# Right: 1x live-scale comparison (Small Tent vs Large Expedition Tent vs Scaffolding + Hero + Tool Icons)
$rx = 224
$qg.DrawImage($tGrass, $rx, 0, 160, 160)
$qg.DrawImage($tGrass, $rx + 160, 0, 160, 160)
$qg.DrawImage($tGrass, $rx + 320, 0, 160, 160)
$qg.DrawImage($tGrass, $rx, 160, 160, 160)
$qg.DrawImage($tGrass, $rx + 160, 160, 160, 160)
$qg.DrawImage($tGrass, $rx + 320, 160, 160, 160)

$qg.DrawImage($sCampTent,  $rx + 12,  16)
$qg.DrawImage($bLargeTent, $rx + 150, 8)
$qg.DrawImage($bScaffold,  $rx + 14,  126)
$qg.DrawImage($sHero,      $rx + 178, 138)

$uiBg = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#1E2024"))
$qg.FillRectangle($uiBg, $rx + 190, 210, 118, 34)
$uiBg.Dispose()
$qg.DrawImage($bIconAxe,    $rx + 198, 215)
$qg.DrawImage($bIconPick,   $rx + 236, 215)
$qg.DrawImage($bIconHammer, $rx + 274, 215)
$qg.Dispose()

$qa2x = New-Object System.Drawing.Bitmap(($qa1x.Width * 2), ($qa1x.Height * 2))
$qg2 = [System.Drawing.Graphics]::FromImage($qa2x)
$qg2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg2.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$qg2.DrawImage($qa1x, 0, 0, $qa2x.Width, $qa2x.Height)
$qg2.Dispose()

$qaPath = Join-Path $artDir "building_upgrades_qa.png"
$qa2x.Save($qaPath, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("1:1 Building Upgrades Concept Match QA saved: {0}" -f $qaPath)

foreach ($b in @($bLargeTent, $bLargeInt, $bScaffold, $bIconHammer, $concept1x, $tGrass, $sCampTent, $sHero, $bIconAxe, $bIconPick, $qa1x, $qa2x)) {
    $b.Dispose()
}
