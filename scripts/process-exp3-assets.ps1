Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class Exp3AssetProcessor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }
    static readonly Color Ink = Hex("#1E2024");

    // Locked Clear-Sky Highland 40 palette (identical to process-missing-batch1.ps1)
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
        return (c.R > 140 && c.B > 130 && c.G < 135 && (c.R - c.G) > 44 && (c.B - c.G) > 38);
    }

    static bool IsMagentaOrCyanHalo(Color c, bool stripOuterBlueViolet) {
        if (c.R > c.G + 18 && c.B > c.G + 14 && c.R > 88 && c.B > 82) return true;
        if (stripOuterBlueViolet && c.B > c.G + 12 && c.B > 125 && c.R < 175) return true;
        if (stripOuterBlueViolet && c.B > c.R + 28 && c.G > c.R + 18 && c.B > 145) return true;
        return false;
    }

    public static Bitmap ExtractBoxCropped(Bitmap sheet, double fx0, double fy0, double fx1, double fy1, bool stripGlowHalo = false) {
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
            if (IsMagentaKey(c) || (stripGlowHalo && c.B > 165 && c.R > 75 && c.G < 165)) {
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
        // Interior magenta pockets
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (!bg[x, y] && IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y)))
                    bg[x, y] = true;

        int passes = stripGlowHalo ? 5 : 2;
        for (int pass = 0; pass < passes; pass++) {
            bool[,] bg2 = (bool[,])bg.Clone();
            for (int y = 1; y < h - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    if (bg[x, y]) continue;
                    bool touches = bg[x - 1, y] || bg[x + 1, y] || bg[x, y - 1] || bg[x, y + 1];
                    if (touches && IsMagentaOrCyanHalo(sheet.GetPixel(x0 + x, y0 + y), stripGlowHalo))
                        bg2[x, y] = true;
                }
            }
            bg = bg2;
        }

        // Remove tiny stray specks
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
                if (pts.Count < 14) {
                    foreach (int idx in pts) bg[idx % w, idx / w] = true;
                }
            }
        }

        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (!bg[x, y]) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < minX) return new Bitmap(1, 1);

        int cw = maxX - minX + 1;
        int ch = maxY - minY + 1;
        Bitmap outBmp = new Bitmap(cw, ch, PixelFormat.Format32bppArgb);
        for (int y = 0; y < ch; y++) {
            for (int x = 0; x < cw; x++) {
                if (bg[minX + x, minY + y]) outBmp.SetPixel(x, y, Color.Transparent);
                else outBmp.SetPixel(x, y, sheet.GetPixel(x0 + minX + x, y0 + minY + y));
            }
        }
        return outBmp;
    }

    public static Bitmap ResizeQuantizeOutline(Bitmap src, int maxW, int maxH, bool enforceInkOutline) {
        double scale = Math.Min((double)maxW / src.Width, (double)maxH / src.Height);
        int dw = Math.Max(1, (int)Math.Round(src.Width * scale));
        int dh = Math.Max(1, (int)Math.Round(src.Height * scale));
        Bitmap tmp = new Bitmap(dw, dh, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(tmp)) {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.Half;
            g.DrawImage(src, new Rectangle(0, 0, dw, dh));
        }

        Bitmap outBmp = new Bitmap(dw + 2, dh + 2, PixelFormat.Format32bppArgb);
        for (int y = 0; y < dh; y++) {
            for (int x = 0; x < dw; x++) {
                Color c = tmp.GetPixel(x, y);
                if (c.A >= 120) {
                    if (IsMagentaKey(c)) outBmp.SetPixel(x + 1, y + 1, Color.Transparent);
                    else outBmp.SetPixel(x + 1, y + 1, SnapPalette(c));
                } else {
                    outBmp.SetPixel(x + 1, y + 1, Color.Transparent);
                }
            }
        }
        tmp.Dispose();

        if (enforceInkOutline) {
            Bitmap copy = (Bitmap)outBmp.Clone();
            int ow = outBmp.Width, oh = outBmp.Height;
            for (int y = 1; y < oh - 1; y++) {
                for (int x = 1; x < ow - 1; x++) {
                    Color c = copy.GetPixel(x, y);
                    if (c.A == 0) continue;
                    bool edge = copy.GetPixel(x - 1, y).A == 0 || copy.GetPixel(x + 1, y).A == 0
                             || copy.GetPixel(x, y - 1).A == 0 || copy.GetPixel(x, y + 1).A == 0;
                    if (edge) outBmp.SetPixel(x, y, Ink);
                }
            }
            copy.Dispose();
        }
        return outBmp;
    }

    public static Bitmap SaveIntoCell(Bitmap cropped, int cellW, int cellH, int maxW, int maxH, bool alignBottom, string outPath) {
        Bitmap q = ResizeQuantizeOutline(cropped, maxW, maxH, true);
        Bitmap cell = new Bitmap(cellW, cellH, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(cell)) {
            g.Clear(Color.Transparent);
            g.InterpolationMode = InterpolationMode.NearestNeighbor;
            int px = (cellW - q.Width) / 2;
            int py = alignBottom ? (cellH - q.Height - 2) : (cellH - q.Height) / 2;
            g.DrawImage(q, Math.Max(0, px), Math.Max(0, py), q.Width, q.Height);
        }
        q.Dispose();
        cell.Save(outPath, ImageFormat.Png);
        return cell;
    }

    public static Bitmap DeriveEmptyFruitTree(Bitmap tree, bool isApple, string outPath) {
        Bitmap copy = (Bitmap)tree.Clone();
        int w = copy.Width, h = copy.Height;
        int maxY = (int)(h * 0.80);
        bool[,] mask = new bool[w, h];
        // Pass 1: flag all fruit pixels (both highlight & shadow tones of red apple / golden pear)
        for (int y = 0; y < maxY; y++) {
            for (int x = 0; x < w; x++) {
                Color c = copy.GetPixel(x, y);
                if (c.A == 0) continue;
                bool isFruit = isApple
                    ? (c.R > c.G + 16 && c.R > 72 && c.B < c.R - 10)
                    : (c.R >= 145 && c.G >= 100 && c.B <= 125 && c.R >= c.B + 35 && c.G <= c.R + 10);
                if (isFruit) mask[x, y] = true;
            }
        }
        // Pass 2: expand 2px into interior dark outlines/stems touching fruit (never erasing outer silhouette border)
        for (int p = 0; p < 2; p++) {
            bool[,] mask2 = (bool[,])mask.Clone();
            for (int y = 1; y < maxY - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    if (mask[x, y]) continue;
                    Color c = copy.GetPixel(x, y);
                    if (c.A == 0) continue;
                    bool touchesOuterBg = copy.GetPixel(x - 1, y).A == 0 || copy.GetPixel(x + 1, y).A == 0
                                       || copy.GetPixel(x, y - 1).A == 0 || copy.GetPixel(x, y + 1).A == 0;
                    if (touchesOuterBg) continue;
                    bool touchesFruit = mask[x - 1, y] || mask[x + 1, y] || mask[x, y - 1] || mask[x, y + 1];
                    bool isDarkOrWarm = (c.R < 90 && c.G < 90 && c.B < 90) || (c.R > c.G + 8);
                    if (touchesFruit && isDarkOrWarm) {
                        mask2[x, y] = true;
                    }
                }
            }
            mask = mask2;
        }
        // Pass 3: fill masked regions with smooth Highland canopy clusters matching vertical height
        Color leafLight = Hex("#72A44C");
        Color leafBase  = Hex("#4E7B3C");
        Color leafMid   = Hex("#446E3C");
        Color leafDark  = Hex("#325432");
        for (int y = 0; y < maxY; y++) {
            for (int x = 0; x < w; x++) {
                if (!mask[x, y]) continue;
                double shade = (double)y / maxY * 0.65 + (double)x / w * 0.35;
                int cluster = ((x / 2) * 5 + (y / 2) * 9) & 3;
                Color fill = shade < 0.38
                    ? (cluster == 0 ? leafBase : leafLight)
                    : shade < 0.64
                        ? (cluster == 0 ? leafDark : cluster == 3 ? leafLight : leafBase)
                        : (cluster == 0 ? leafDark : leafMid);
                copy.SetPixel(x, y, fill);
            }
        }
        copy.Save(outPath, ImageFormat.Png);
        return copy;
    }

    public static void BuildQaSheet(string paletteRefPath, string[] paths, string outPath) {
        Bitmap refImg = new Bitmap(paletteRefPath);
        int cropW = Math.Min(320, refImg.Width);
        int cropH = Math.Min(260, refImg.Height);
        Bitmap qa = new Bitmap(960, 480, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(qa)) {
            g.Clear(Hex("#72A44C"));
            g.InterpolationMode = InterpolationMode.NearestNeighbor;
            g.DrawImage(refImg, new Rectangle(12, 12, cropW, cropH), new Rectangle(240, 220, cropW, cropH), GraphicsUnit.Pixel);
            int x = cropW + 28, y = 16, rowH = 0;
            foreach (string p in paths) {
                if (!File.Exists(p)) continue;
                using (Bitmap sp = new Bitmap(p)) {
                    if (x + sp.Width + 14 > qa.Width - 12) {
                        x = cropW + 28;
                        y += rowH + 14;
                        rowH = 0;
                    }
                    if (y + sp.Height > qa.Height - 10) {
                        x = 16;
                        y = Math.Max(y, cropH + 28);
                    }
                    g.DrawImage(sp, x, y, sp.Width, sp.Height);
                    x += sp.Width + 12;
                    if (sp.Height > rowH) rowH = sp.Height;
                }
            }
        }
        refImg.Dispose();
        qa.Save(outPath, ImageFormat.Png);
        qa.Dispose();
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$artDir = "C:\Users\tocot\.gemini\antigravity\brain\c35f8f21-ed68-48c3-b579-23f2cb2c5673"
$structSheet = [System.Drawing.Bitmap]::FromFile("$artDir\raw_exp3_structures_1798566700584.jpg")
$floraSheet  = [System.Drawing.Bitmap]::FromFile("$artDir\raw_exp3_flora_boss_1798566701622.jpg")
$iconSheet   = [System.Drawing.Bitmap]::FromFile("$artDir\raw_exp3_icons_1798566701344.jpg")

$sprDir = "public\assets\sprites"
$icoDir = "public\assets\icons"
$qaList = New-Object System.Collections.Generic.List[string]

# Sheet A (3x2 structures)
$sItems = @(
    @{ name="ancient_shrine";   fx0=0.02; fy0=0.02; fx1=0.33; fy1=0.50; cw=96;  ch=112; mw=90; mh=104; glow=$false },
    @{ name="waystone_dormant"; fx0=0.36; fy0=0.02; fx1=0.65; fy1=0.50; cw=64;  ch=100; mw=58; mh=94;  glow=$false },
    @{ name="waystone_active";  fx0=0.68; fy0=0.02; fx1=0.98; fy1=0.50; cw=64;  ch=100; mw=58; mh=94;  glow=$true  },
    @{ name="beehive";          fx0=0.02; fy0=0.52; fx1=0.33; fy1=0.98; cw=48;  ch=56;  mw=42; mh=50;  glow=$false },
    @{ name="terrace_ramp_se";  fx0=0.34; fy0=0.52; fx1=0.66; fy1=0.98; cw=96;  ch=72;  mw=90; mh=66;  glow=$false },
    @{ name="terrace_ramp_sw";  fx0=0.67; fy0=0.52; fx1=0.99; fy1=0.98; cw=96;  ch=72;  mw=90; mh=66;  glow=$false }
)
foreach ($it in $sItems) {
    $crop = [Exp3AssetProcessor]::ExtractBoxCropped($structSheet, $it.fx0, $it.fy0, $it.fx1, $it.fy1, $it.glow)
    $out = "$sprDir\$($it.name).png"
    $saved = [Exp3AssetProcessor]::SaveIntoCell($crop, $it.cw, $it.ch, $it.mw, $it.mh, $true, $out)
    $crop.Dispose(); $saved.Dispose()
    $qaList.Add($out)
    Write-Output "Exported $out"
}

# Sheet B (4x3 flora & boss)
$appleCrop = [Exp3AssetProcessor]::ExtractBoxCropped($floraSheet, 0.01, 0.01, 0.25, 0.36, $false)
$appleBmp  = [Exp3AssetProcessor]::ResizeQuantizeOutline($appleCrop, 108, 128, $true)
$appleBmp.Save("$sprDir\apple_tree.png", [System.Drawing.Imaging.ImageFormat]::Png)
$appleEmpty = [Exp3AssetProcessor]::DeriveEmptyFruitTree($appleBmp, $true, "$sprDir\apple_tree_empty.png")
$appleCrop.Dispose(); $appleBmp.Dispose(); $appleEmpty.Dispose()
$qaList.Add("$sprDir\apple_tree.png"); $qaList.Add("$sprDir\apple_tree_empty.png")

$pearCrop = [Exp3AssetProcessor]::ExtractBoxCropped($floraSheet, 0.26, 0.01, 0.49, 0.36, $false)
$pearBmp  = [Exp3AssetProcessor]::ResizeQuantizeOutline($pearCrop, 102, 126, $true)
$pearBmp.Save("$sprDir\pear_tree.png", [System.Drawing.Imaging.ImageFormat]::Png)
$pearEmpty = [Exp3AssetProcessor]::DeriveEmptyFruitTree($pearBmp, $false, "$sprDir\pear_tree_empty.png")
$pearCrop.Dispose(); $pearBmp.Dispose(); $pearEmpty.Dispose()
$qaList.Add("$sprDir\pear_tree.png"); $qaList.Add("$sprDir\pear_tree_empty.png")

$bItems = @(
    @{ name="enemy_warlord_se"; fx0=0.50; fy0=0.01; fx1=0.75; fy1=0.36; cw=72; ch=72; mw=66; mh=66; bot=$true },
    @{ name="enemy_warlord_ne"; fx0=0.75; fy0=0.01; fx1=0.99; fy1=0.36; cw=72; ch=72; mw=66; mh=66; bot=$true },
    @{ name="crop_melon_1";     fx0=0.01; fy0=0.36; fx1=0.23; fy1=0.66; cw=28; ch=24; mw=24; mh=20; bot=$true },
    @{ name="crop_melon_2";     fx0=0.24; fy0=0.36; fx1=0.50; fy1=0.66; cw=36; ch=28; mw=32; mh=24; bot=$true },
    @{ name="crop_melon_3";     fx0=0.50; fy0=0.36; fx1=0.75; fy1=0.66; cw=42; ch=32; mw=38; mh=28; bot=$true },
    @{ name="crop_pumpkin_1";   fx0=0.76; fy0=0.36; fx1=0.99; fy1=0.66; cw=28; ch=24; mw=24; mh=20; bot=$true },
    @{ name="crop_pumpkin_2";   fx0=0.01; fy0=0.66; fx1=0.26; fy1=0.98; cw=36; ch=28; mw=32; mh=24; bot=$true },
    @{ name="crop_pumpkin_3";   fx0=0.26; fy0=0.66; fx1=0.51; fy1=0.98; cw=42; ch=32; mw=38; mh=28; bot=$true },
    @{ name="crop_frostroot_1"; fx0=0.53; fy0=0.68; fx1=0.75; fy1=0.98; cw=28; ch=24; mw=24; mh=20; bot=$true },
    @{ name="crop_frostroot_2"; fx0=0.75; fy0=0.66; fx1=0.99; fy1=0.98; cw=36; ch=28; mw=32; mh=24; bot=$true }
)
foreach ($it in $bItems) {
    $crop = [Exp3AssetProcessor]::ExtractBoxCropped($floraSheet, $it.fx0, $it.fy0, $it.fx1, $it.fy1, $false)
    $out = "$sprDir\$($it.name).png"
    $saved = [Exp3AssetProcessor]::SaveIntoCell($crop, $it.cw, $it.ch, $it.mw, $it.mh, $it.bot, $out)
    $crop.Dispose(); $saved.Dispose()
    $qaList.Add($out)
    Write-Output "Exported $out"
}

# Sheet C (4x4 icons + crop_frostroot_3)
$icons = @(
    @("icon_melon_seed",       "icon_sun_melon",        "icon_pumpkin_seed",    "icon_autumn_pumpkin"),
    @("icon_frostroot_seed",   "icon_winter_frostroot", "icon_apple_sapling",   "icon_highland_apple"),
    @("icon_pear_sapling",     "icon_golden_pear",      "icon_wild_honey",      "icon_spiced_cider"),
    @("icon_honey_feast",      "icon_frostroot_elixir", "icon_runic_blade",     "__CROP_FROSTROOT_3__")
)
for ($r = 0; $r -lt 4; $r++) {
    for ($c = 0; $c -lt 4; $c++) {
        $name = $icons[$r][$c]
        $fx0 = $c * 0.25 + 0.01
        $fy0 = $r * 0.25 + 0.01
        $fx1 = ($c + 1) * 0.25 - 0.01
        $fy1 = ($r + 1) * 0.25 - 0.01
        $crop = [Exp3AssetProcessor]::ExtractBoxCropped($iconSheet, $fx0, $fy0, $fx1, $fy1, $false)
        if ($name -eq "__CROP_FROSTROOT_3__") {
            $out = "$sprDir\crop_frostroot_3.png"
            $saved = [Exp3AssetProcessor]::SaveIntoCell($crop, 42, 34, 38, 30, $true, $out)
        } else {
            $out = "$icoDir\$name.png"
            $saved = [Exp3AssetProcessor]::SaveIntoCell($crop, 32, 32, 28, 28, $false, $out)
        }
        $crop.Dispose(); $saved.Dispose()
        $qaList.Add($out)
        Write-Output "Exported $out"
    }
}

$structSheet.Dispose(); $floraSheet.Dispose(); $iconSheet.Dispose()
New-Item -ItemType Directory -Force -Path "scratch" | Out-Null
[Exp3AssetProcessor]::BuildQaSheet("docs\concept-art\palettes\palette_h2_clear_highland.jpg", $qaList.ToArray(), "scratch\qa_exp3.png")
Write-Output "Built scratch\qa_exp3.png"
