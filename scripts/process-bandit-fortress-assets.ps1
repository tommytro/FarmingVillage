Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class BanditFortressProcessor {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }
    static readonly Color Ink = Hex("#1E2024");

    // Strict Clear-Sky Highland 40 palette (zero magenta/purple so zero halo speckles!)
    static readonly Color[] PALETTE = new Color[] {
        Hex("#1E2024"), Hex("#34363C"), Hex("#585856"), Hex("#F5F2E0"),
        Hex("#325432"), Hex("#4E7B3C"), Hex("#72A44C"), Hex("#98C462"), Hex("#B0D676"),
        Hex("#1E322C"), Hex("#2E4E38"), Hex("#446E3C"), Hex("#669448"),
        Hex("#3D2A22"), Hex("#503B2E"), Hex("#6E4E38"), Hex("#7E644C"), Hex("#9A7554"), Hex("#B4A078"), Hex("#D8CCA4"),
        Hex("#4A4D50"), Hex("#6E706C"), Hex("#9E9C8E"), Hex("#CFCBB6"), Hex("#ECEAD8"),
        Hex("#542826"), Hex("#843E34"), Hex("#B45E4A"), Hex("#D6886E"), Hex("#F0C49E"),
        Hex("#3A2522"), Hex("#5C3C32"), Hex("#6E4730"), Hex("#805744"), Hex("#9A6B46"), Hex("#A87B5E"), Hex("#C09266"),
        Hex("#2E5664"), Hex("#528C94"), Hex("#92C8C8"),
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
        return (c.R > 155 && c.B > 145 && c.G < 135 && (c.R - c.G) > 52 && (c.B - c.G) > 45);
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
                    crop.SetPixel(x, y, sheet.GetPixel(x0 + minX + x, y0 + minY + y));
        return crop;
    }

    static Bitmap DownscaleQuantize(Bitmap src, int targetW, int targetH) {
        Bitmap dst = new Bitmap(targetW, targetH, PixelFormat.Format32bppArgb);
        double sx = (double)src.Width / targetW;
        double sy = (double)src.Height / targetH;
        for (int oy = 0; oy < targetH; oy++) {
            int iy0 = Math.Max(0, (int)Math.Floor(oy * sy));
            int iy1 = Math.Min(src.Height, Math.Max(iy0 + 1, (int)Math.Ceiling((oy + 1) * sy)));
            for (int ox = 0; ox < targetW; ox++) {
                int ix0 = Math.Max(0, (int)Math.Floor(ox * sx));
                int ix1 = Math.Min(src.Width, Math.Max(ix0 + 1, (int)Math.Ceiling((ox + 1) * sx)));
                int total = 0, dark = 0;
                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++) {
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        Color c = src.GetPixel(x, y);
                        if (c.A > 128 && !IsMagentaHalo(c)) {
                            samples.Add(c);
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 60) dark++;
                        }
                    }
                }
                if (samples.Count == 0 || samples.Count * 100 < total * 34) continue;
                if (dark * 100 >= samples.Count * 36) {
                    dst.SetPixel(ox, oy, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox, oy, SnapPalette(samples[samples.Count / 2]));
            }
        }
        return dst;
    }

    public static Bitmap ExtractFitHeight(Bitmap sheet, int cols, int rows, int col, int row, int targetH) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row)) {
            int targetW = Math.Max(1, (int)Math.Round((double)crop.Width * targetH / Math.Max(1, crop.Height)));
            return DownscaleQuantize(crop, targetW, targetH);
        }
    }

    public static Bitmap ExtractFitWidth(Bitmap sheet, int cols, int rows, int col, int row, int targetW) {
        using (Bitmap crop = ExtractCellCropped(sheet, cols, rows, col, row)) {
            int targetH = Math.Max(1, (int)Math.Round((double)crop.Height * targetW / Math.Max(1, crop.Width)));
            return DownscaleQuantize(crop, targetW, targetH);
        }
    }

    public static Bitmap ExtractIcon24(Bitmap sheet) {
        using (Bitmap crop = ExtractCellCropped(sheet, 1, 1, 0, 0)) {
            int maxDim = 22;
            int w, h;
            if (crop.Width >= crop.Height) {
                w = maxDim;
                h = Math.Max(1, (int)Math.Round((double)crop.Height * maxDim / Math.Max(1, crop.Width)));
            } else {
                h = maxDim;
                w = Math.Max(1, (int)Math.Round((double)crop.Width * maxDim / Math.Max(1, crop.Height)));
            }
            using (Bitmap small = DownscaleQuantize(crop, w, h)) {
                Bitmap icon = new Bitmap(24, 24, PixelFormat.Format32bppArgb);
                int ox = (24 - w) / 2;
                int oy = (24 - h) / 2;
                for (int y = 0; y < h; y++)
                    for (int x = 0; x < w; x++)
                        icon.SetPixel(ox + x, oy + y, small.GetPixel(x, y));
                return icon;
            }
        }
    }

    public static void BuildQaSheet(string conceptPath, string banditRefPath, string[] spritePaths, string[] labels, string outPath) {
        int w = 1040, h = 620;
        using (Bitmap qa = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(qa)) {
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
            g.Clear(ColorTranslator.FromHtml("#1E2024"));

            using (Font titleFont = new Font("Consolas", 12, FontStyle.Bold))
            using (Font labelFont = new Font("Consolas", 9.5f, FontStyle.Bold))
            using (Brush ivory = new SolidBrush(ColorTranslator.FromHtml("#F5F2E0")))
            using (Brush grass = new SolidBrush(ColorTranslator.FromHtml("#72A44C"))) {
                g.DrawString("CONCEPT MATCH QA — NE BANDIT FORTRESS, BANDIT KING BOSS & STEEL SWORD", titleFont, ivory, 16, 12);

                using (Bitmap concept = new Bitmap(conceptPath)) {
                    g.DrawImage(concept, new Rectangle(16, 44, 300, 185));
                }
                g.DrawString("Master Reference (Clear-Sky Highland 40)", labelFont, ivory, 16, 234);

                g.FillRectangle(grass, 336, 44, 688, 558);
                g.DrawString("2x/3x Scale Check (Bandit Swordsman Ref vs Archer vs Larger Bandit King Boss)", labelFont, ivory, 336, 24);

                // Top Row (3x): Bandit Swordsman Ref, Archer SE, Archer NE, Bandit King SE, Bandit King NE
                int sChar = 2;
                int baseY1 = 230;
                int[] x1 = new int[] { 395, 485, 580, 715, 865 };
                using (Bitmap bRef = new Bitmap(banditRefPath)) {
                    int rw = bRef.Width * sChar, rh = bRef.Height * sChar;
                    g.DrawImage(bRef, new Rectangle(x1[0] - rw / 2, baseY1 - rh, rw, rh));
                    g.DrawString("Swordsman", labelFont, ivory, x1[0] - 32, baseY1 + 6);
                }
                for (int i = 0; i < 4; i++) {
                    using (Bitmap sp = new Bitmap(spritePaths[i])) {
                        int sw = sp.Width * sChar, sh = sp.Height * sChar;
                        g.DrawImage(sp, new Rectangle(x1[i + 1] - sw / 2, baseY1 - sh, sw, sh));
                        g.DrawString(labels[i], labelFont, ivory, x1[i + 1] - 36, baseY1 + 6);
                    }
                }

                // Bottom Row (2x): Palisade Wall, Gate Closed, Gate Open, Treasure Chest, Steel Sword Icon (4x)
                int baseY2 = 550;
                int[] x2 = new int[] { 420, 575, 765, 920, 165 };
                int[] sc2 = new int[] { 2, 2, 2, 2, 5 };
                for (int i = 4; i < spritePaths.Length; i++) {
                    using (Bitmap sp = new Bitmap(spritePaths[i])) {
                        int k = i - 4;
                        int sc = sc2[k];
                        int sw = sp.Width * sc, sh = sp.Height * sc;
                        int bx = x2[k];
                        int by = (k == 4) ? 450 : baseY2;
                        g.DrawImage(sp, new Rectangle(bx - sw / 2, by - sh, sw, sh));
                        g.DrawString(labels[i], labelFont, ivory, bx - 44, by + 8);
                    }
                }
            }
            qa.Save(outPath, ImageFormat.Png);
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"
$archerSheet = New-Object System.Drawing.Bitmap "$artDir\enemy_archer_boss_sheet_v3_1798231816960.jpg"
$kingSheet   = New-Object System.Drawing.Bitmap "$artDir\enemy_archer_boss_sheet_1798231700893.jpg"
$structSheet = New-Object System.Drawing.Bitmap "$artDir\bandit_fortress_structures_sheet_final_1798231798541.jpg"
$swordSheet  = New-Object System.Drawing.Bitmap "$artDir\icon_highland_steel_sword_v2_1798231720229.jpg"

$sprDir  = "$root\public\assets\sprites"
$iconDir = "$root\public\assets\icons"

$archSE = [BanditFortressProcessor]::ExtractFitHeight($archerSheet, 2, 2, 0, 0, 50)
$archNE = [BanditFortressProcessor]::ExtractFitHeight($archerSheet, 2, 2, 1, 0, 50)
$kingSE = [BanditFortressProcessor]::ExtractFitHeight($kingSheet, 2, 2, 0, 1, 68)
$kingNE = [BanditFortressProcessor]::ExtractFitHeight($kingSheet, 2, 2, 1, 1, 68)

$wall       = [BanditFortressProcessor]::ExtractFitWidth($structSheet, 2, 2, 0, 0, 66)
$gateClosed = [BanditFortressProcessor]::ExtractFitWidth($structSheet, 2, 2, 1, 0, 112)
$gateOpen   = [BanditFortressProcessor]::ExtractFitWidth($structSheet, 2, 2, 0, 1, 112)
$chest      = [BanditFortressProcessor]::ExtractFitHeight($structSheet, 2, 2, 1, 1, 34)
$steelSword = [BanditFortressProcessor]::ExtractIcon24($swordSheet)

$archSE.Save("$sprDir\enemy_archer_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$archNE.Save("$sprDir\enemy_archer_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)
$kingSE.Save("$sprDir\enemy_bandit_king_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$kingNE.Save("$sprDir\enemy_bandit_king_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)
$wall.Save("$sprDir\palisade_wall.png", [System.Drawing.Imaging.ImageFormat]::Png)
$gateClosed.Save("$sprDir\bandit_gate_closed.png", [System.Drawing.Imaging.ImageFormat]::Png)
$gateOpen.Save("$sprDir\bandit_gate_open.png", [System.Drawing.Imaging.ImageFormat]::Png)
$chest.Save("$sprDir\bandit_treasure_chest.png", [System.Drawing.Imaging.ImageFormat]::Png)
$steelSword.Save("$iconDir\icon_steel_sword.png", [System.Drawing.Imaging.ImageFormat]::Png)

Write-Host ("Archer SE: {0}x{1}, NE: {2}x{3}" -f $archSE.Width, $archSE.Height, $archNE.Width, $archNE.Height)
Write-Host ("King   SE: {0}x{1}, NE: {2}x{3}" -f $kingSE.Width, $kingSE.Height, $kingNE.Width, $kingNE.Height)
Write-Host ("Wall: {0}x{1}, GateClosed: {2}x{3}, GateOpen: {4}x{5}, Chest: {6}x{7}" -f $wall.Width, $wall.Height, $gateClosed.Width, $gateClosed.Height, $gateOpen.Width, $gateOpen.Height, $chest.Width, $chest.Height)

$archSE.Dispose(); $archNE.Dispose(); $kingSE.Dispose(); $kingNE.Dispose()
$wall.Dispose(); $gateClosed.Dispose(); $gateOpen.Dispose(); $chest.Dispose(); $steelSword.Dispose()
$archerSheet.Dispose(); $kingSheet.Dispose(); $structSheet.Dispose(); $swordSheet.Dispose()

[BanditFortressProcessor]::BuildQaSheet(
    "$root\docs\concept-art\palettes\palette_h2_clear_highland.jpg",
    "$sprDir\enemy_bandit_se.png",
    @(
        "$sprDir\enemy_archer_se.png",
        "$sprDir\enemy_archer_ne.png",
        "$sprDir\enemy_bandit_king_se.png",
        "$sprDir\enemy_bandit_king_ne.png",
        "$sprDir\palisade_wall.png",
        "$sprDir\bandit_gate_closed.png",
        "$sprDir\bandit_gate_open.png",
        "$sprDir\bandit_treasure_chest.png",
        "$iconDir\icon_steel_sword.png"
    ),
    @("Archer SE", "Archer NE", "Bandit King SE", "Bandit King NE", "Palisade Wall", "Gate Closed", "Gate Open", "Loot Chest", "Steel Sword 24px"),
    "$artDir\bandit_fortress_assets_qa.png"
)
Write-Host "QA Sheet written to $artDir\bandit_fortress_assets_qa.png"
