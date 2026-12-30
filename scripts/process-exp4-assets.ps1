Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;

public static class Exp4AssetProcessor {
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
        return (c.R > 135 && c.B > 125 && c.G < 135 && (c.R - c.G) > 40 && (c.B - c.G) > 35);
    }

    static bool IsMagentaHalo(Color c) {
        return (c.R > c.G + 16 && c.B > c.G + 12 && c.R > 82 && c.B > 76);
    }

    public static Bitmap ExtractBoxCropped(Bitmap sheet, double fx0, double fy0, double fx1, double fy1) {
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
            if (IsMagentaKey(c)) {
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
        // Remove interior magenta pockets (between legs, bowstrings, axe hafts, etc.)
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (!bg[x, y] && IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y)))
                    bg[x, y] = true;

        // 2-pass halo erosion along background edges
        for (int pass = 0; pass < 2; pass++) {
            bool[,] bg2 = (bool[,])bg.Clone();
            for (int y = 1; y < h - 1; y++) {
                for (int x = 1; x < w - 1; x++) {
                    if (bg[x, y]) continue;
                    bool touches = bg[x - 1, y] || bg[x + 1, y] || bg[x, y - 1] || bg[x, y + 1];
                    if (touches && IsMagentaHalo(sheet.GetPixel(x0 + x, y0 + y)))
                        bg2[x, y] = true;
                }
            }
            bg = bg2;
        }

        // Remove tiny stray specks (<14 px)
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
                    if (IsMagentaKey(c) || IsMagentaHalo(c)) outBmp.SetPixel(x + 1, y + 1, Color.Transparent);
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

    public static void BuildQaSheet(string paletteRefPath, string[] paths, string outPath) {
        Bitmap refImg = new Bitmap(paletteRefPath);
        int cropW = Math.Min(300, refImg.Width);
        int cropH = Math.Min(260, refImg.Height);
        Bitmap qa = new Bitmap(960, 520, PixelFormat.Format32bppArgb);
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

$artDir = "C:\Users\tocot\.gemini\antigravity\brain\c0cd892b-693f-4a77-9ba3-e54e8ef0f2f8"
$bossSheet  = [System.Drawing.Bitmap]::FromFile("$artDir\sheet_exp4_cave_bosses_1798584329026.jpg")
$propSheet  = [System.Drawing.Bitmap]::FromFile("$artDir\sheet_exp4_stronghold_props_v2_1798584341918.jpg")
$iconSheet  = [System.Drawing.Bitmap]::FromFile("$artDir\sheet_exp4_icons_1798584332478.jpg")

$sprDir = "public\assets\sprites"
$icoDir = "public\assets\icons"
$qaList = New-Object System.Collections.Generic.List[string]

# Sheet A: 2x3 Cave Bosses
$aItems = @(
    @{ name="enemy_broodmother_se";     fx0=0.00; fy0=0.01; fx1=0.50; fy1=0.33; cw=80; ch=68; mw=74; mh=62 },
    @{ name="enemy_broodmother_ne";     fx0=0.50; fy0=0.01; fx1=1.00; fy1=0.33; cw=80; ch=68; mw=74; mh=62 },
    @{ name="enemy_goblin_warchief_se"; fx0=0.00; fy0=0.34; fx1=0.50; fy1=0.67; cw=72; ch=72; mw=64; mh=66 },
    @{ name="enemy_goblin_warchief_ne"; fx0=0.50; fy0=0.34; fx1=1.00; fy1=0.67; cw=72; ch=72; mw=64; mh=66 },
    @{ name="enemy_crystal_golem_se";   fx0=0.00; fy0=0.67; fx1=0.50; fy1=0.99; cw=84; ch=86; mw=76; mh=80 },
    @{ name="enemy_crystal_golem_ne";   fx0=0.50; fy0=0.67; fx1=1.00; fy1=0.99; cw=84; ch=86; mw=76; mh=80 }
)
foreach ($it in $aItems) {
    $crop = [Exp4AssetProcessor]::ExtractBoxCropped($bossSheet, $it.fx0, $it.fy0, $it.fx1, $it.fy1)
    $out = "$sprDir\$($it.name).png"
    $saved = [Exp4AssetProcessor]::SaveIntoCell($crop, $it.cw, $it.ch, $it.mw, $it.mh, $true, $out)
    $crop.Dispose(); $saved.Dispose()
    $qaList.Add($out)
    Write-Output "Exported $out ($($it.cw)x$($it.ch))"
}

# Sheet B: 4x2 Stronghold Bosses & Festival/Cave Props
$bItems = @(
    @{ name="enemy_briar_captain_se";      fx0=0.00; fy0=0.01; fx1=0.25; fy1=0.50; cw=70;  ch=74; mw=64; mh=68 },
    @{ name="enemy_briar_captain_ne";      fx0=0.25; fy0=0.01; fx1=0.50; fy1=0.50; cw=70;  ch=74; mw=64; mh=68 },
    @{ name="enemy_frostpeak_champion_se"; fx0=0.50; fy0=0.01; fx1=0.75; fy1=0.50; cw=78;  ch=80; mw=72; mh=74 },
    @{ name="enemy_frostpeak_champion_ne"; fx0=0.75; fy0=0.01; fx1=1.00; fy1=0.50; cw=78;  ch=80; mw=72; mh=74 },
    @{ name="festival_stall";              fx0=0.00; fy0=0.50; fx1=0.25; fy1=0.99; cw=100; ch=92; mw=94; mh=86 },
    @{ name="festival_banner";             fx0=0.25; fy0=0.50; fx1=0.50; fy1=0.99; cw=48;  ch=78; mw=42; mh=72 },
    @{ name="cave_glow_shroom";            fx0=0.50; fy0=0.50; fx1=0.75; fy1=0.99; cw=40;  ch=40; mw=34; mh=34 },
    @{ name="cave_mine_cart";              fx0=0.75; fy0=0.50; fx1=1.00; fy1=0.99; cw=58;  ch=48; mw=52; mh=42 }
)
foreach ($it in $bItems) {
    $crop = [Exp4AssetProcessor]::ExtractBoxCropped($propSheet, $it.fx0, $it.fy0, $it.fx1, $it.fy1)
    $out = "$sprDir\$($it.name).png"
    $saved = [Exp4AssetProcessor]::SaveIntoCell($crop, $it.cw, $it.ch, $it.mw, $it.mh, $true, $out)
    $crop.Dispose(); $saved.Dispose()
    $qaList.Add($out)
    Write-Output "Exported $out ($($it.cw)x$($it.ch))"
}

# Sheet C: 3x3 Item Icons -> 32x32 PNGs
$icons = @(
    @("icon_spiderfang_blade",    "icon_warchief_cleaver",    "icon_crystal_aegis_armor"),
    @("icon_briar_longblade",     "icon_frostpeak_battleaxe", "icon_blossom_cake"),
    @("icon_solstice_punch",      "icon_harvest_pie",         "icon_frosttide_loaf")
)
for ($r = 0; $r -lt 3; $r++) {
    for ($c = 0; $c -lt 3; $c++) {
        $name = $icons[$r][$c]
        $fx0 = $c / 3.0 + 0.01
        $fy0 = $r / 3.0 + 0.01
        $fx1 = ($c + 1) / 3.0 - 0.01
        $fy1 = ($r + 1) / 3.0 - 0.01
        $crop = [Exp4AssetProcessor]::ExtractBoxCropped($iconSheet, $fx0, $fy0, $fx1, $fy1)
        $out = "$icoDir\$name.png"
        $saved = [Exp4AssetProcessor]::SaveIntoCell($crop, 32, 32, 28, 28, $false, $out)
        $crop.Dispose(); $saved.Dispose()
        $qaList.Add($out)
        Write-Output "Exported $out (32x32)"
    }
}

$bossSheet.Dispose(); $propSheet.Dispose(); $iconSheet.Dispose()
New-Item -ItemType Directory -Force -Path "$artDir\scratch" | Out-Null
[Exp4AssetProcessor]::BuildQaSheet("docs\concept-art\palettes\palette_h2_clear_highland.jpg", $qaList.ToArray(), "$artDir\scratch\qa_exp4_sheet.png")
Write-Output "Built $artDir\scratch\qa_exp4_sheet.png"
