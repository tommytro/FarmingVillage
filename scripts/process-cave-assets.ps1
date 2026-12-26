Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class CaveAssetProcessor {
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
        return Color.FromArgb(c.A, b.R, b.G, b.B);
    }

    // Slightly tolerant for JPEG-compressed #FF00FF magenta backgrounds
    static bool IsMagentaKey(Color c) {
        return (c.R > 145 && c.B > 135 && c.G < 140 && (c.R - c.G) > 48 && (c.B - c.G) > 42);
    }

    static bool IsMagentaHalo(Color c) {
        return (c.R > c.G + 18 && c.B > c.G + 14 && c.R > 90 && c.B > 85);
    }

    public static Bitmap ExtractCellCropped(Bitmap sheet, int cols, int rows, int col, int row) {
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

        // Secondary global magenta pass catches enclosed arch gaps & JPEG pockets
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
                if (!bg[x, y] && IsMagentaKey(sheet.GetPixel(x0 + x, y0 + y)))
                    bg[x, y] = true;

        // 2-pass magenta halo erosion along silhouette edges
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
        if (maxX < minX || maxY < minY) throw new Exception("Empty cell (" + col + "," + row + ")");

        int tw = maxX - minX + 1;
        int th = maxY - minY + 1;
        Bitmap outBmp = new Bitmap(tw, th, PixelFormat.Format32bppArgb);
        for (int y = 0; y < th; y++) {
            for (int x = 0; x < tw; x++) {
                if (bg[minX + x, minY + y]) {
                    outBmp.SetPixel(x, y, Color.Transparent);
                } else {
                    Color c = sheet.GetPixel(x0 + minX + x, y0 + minY + y);
                    // Clean any lingering purple fringe on opaque edge pixels
                    if (c.R > c.G + 14 && c.B > c.G + 10) {
                        outBmp.SetPixel(x, y, Color.Transparent);
                    } else {
                        outBmp.SetPixel(x, y, Color.FromArgb(255, c.R, c.G, c.B));
                    }
                }
            }
        }
        return outBmp;
    }

    public static Bitmap ResizeAndQuantize(Bitmap src, int maxW, int maxH) {
        double scale = Math.Min((double)maxW / src.Width, (double)maxH / src.Height);
        int dw = Math.Max(1, (int)Math.Round(src.Width * scale));
        int dh = Math.Max(1, (int)Math.Round(src.Height * scale));
        Bitmap outBmp = new Bitmap(dw, dh, PixelFormat.Format32bppArgb);
        for (int y = 0; y < dh; y++) {
            int sy = Math.Min(src.Height - 1, (int)Math.Floor((y + 0.5) * src.Height / dh));
            for (int x = 0; x < dw; x++) {
                int sx = Math.Min(src.Width - 1, (int)Math.Floor((x + 0.5) * src.Width / dw));
                Color c = src.GetPixel(sx, sy);
                if (c.A < 128) outBmp.SetPixel(x, y, Color.Transparent);
                else outBmp.SetPixel(x, y, SnapPalette(Color.FromArgb(255, c.R, c.G, c.B)));
            }
        }
        return outBmp;
    }

    public static Bitmap FitIcon32(Bitmap src) {
        Bitmap scaled = ResizeAndQuantize(src, 28, 28);
        Bitmap outBmp = new Bitmap(32, 32, PixelFormat.Format32bppArgb);
        int ox = (32 - scaled.Width) / 2;
        int oy = (32 - scaled.Height) / 2;
        for (int y = 0; y < scaled.Height; y++)
            for (int x = 0; x < scaled.Width; x++)
                outBmp.SetPixel(ox + x, oy + y, scaled.GetPixel(x, y));
        scaled.Dispose();
        return outBmp;
    }

    public static Bitmap CropFloorSwatch(Bitmap sheet, bool rightHalf) {
        int halfW = sheet.Width / 2;
        int xStart = rightHalf ? halfW + 16 : 16;
        int availW = halfW - 32;
        int availH = sheet.Height - 32;
        int side = Math.Min(availW, availH);
        int sx0 = xStart + (availW - side) / 2;
        int sy0 = 16 + (availH - side) / 2;

        Bitmap outBmp = new Bitmap(128, 128, PixelFormat.Format32bppArgb);
        for (int y = 0; y < 128; y++) {
            int sy = sy0 + Math.Min(side - 1, (y * side) / 128);
            for (int x = 0; x < 128; x++) {
                int sx = sx0 + Math.Min(side - 1, (x * side) / 128);
                Color c = sheet.GetPixel(sx, sy);
                outBmp.SetPixel(x, y, SnapPalette(Color.FromArgb(255, c.R, c.G, c.B)));
            }
        }
        return outBmp;
    }

    // Add 1px #1E2024 crisp outline around non-transparent silhouette
    public static Bitmap EnsureInkOutline(Bitmap src) {
        Bitmap outBmp = new Bitmap(src.Width, src.Height, PixelFormat.Format32bppArgb);
        for (int y = 0; y < src.Height; y++) {
            for (int x = 0; x < src.Width; x++) {
                Color c = src.GetPixel(x, y);
                if (c.A >= 128) {
                    outBmp.SetPixel(x, y, c);
                } else {
                    bool adj = false;
                    if (x > 0 && src.GetPixel(x - 1, y).A >= 128) adj = true;
                    else if (x < src.Width - 1 && src.GetPixel(x + 1, y).A >= 128) adj = true;
                    else if (y > 0 && src.GetPixel(x, y - 1).A >= 128) adj = true;
                    else if (y < src.Height - 1 && src.GetPixel(x, y + 1).A >= 128) adj = true;
                    outBmp.SetPixel(x, y, adj ? Ink : Color.Transparent);
                }
            }
        }
        return outBmp;
    }

    // TEMP Guardrail #5 Monster: Cave Slime derived from our real AI-generated Cave Slime Gel blob!
    public static Bitmap BuildTempSlime(Bitmap gelRaw, bool isSE) {
        Bitmap core = ResizeAndQuantize(gelRaw, 32, 26);
        Bitmap padded = new Bitmap(core.Width + 2, core.Height + 2, PixelFormat.Format32bppArgb);
        for (int y = 0; y < core.Height; y++)
            for (int x = 0; x < core.Width; x++)
                padded.SetPixel(x + 1, y + 1, core.GetPixel(x, y));
        Bitmap outlined = EnsureInkOutline(padded);
        padded.Dispose(); core.Dispose();
        if (isSE) {
            int cx = outlined.Width / 2;
            int ey = (int)(outlined.Height * 0.56);
            // Cute crisp dark eyes with tiny ivory glint
            for (int dy = 0; dy < 3; dy++) {
                for (int dx = 0; dx < 2; dx++) {
                    if (cx - 4 + dx >= 0 && ey + dy < outlined.Height) outlined.SetPixel(cx - 4 + dx, ey + dy, Ink);
                    if (cx + 4 + dx < outlined.Width && ey + dy < outlined.Height) outlined.SetPixel(cx + 4 + dx, ey + dy, Ink);
                }
            }
            if (cx - 4 >= 0 && ey < outlined.Height) outlined.SetPixel(cx - 4, ey, Hex("#F5F2E0"));
            if (cx + 4 < outlined.Width && ey < outlined.Height) outlined.SetPixel(cx + 4, ey, Hex("#F5F2E0"));
        }
        return outlined;
    }

    // TEMP Guardrail #5 Monster: Cave Goblin derived from approved enemy_bandit_se/ne.png (smaller + olive skin + brown hood)
    public static Bitmap BuildTempGoblin(Bitmap banditSrc) {
        int dw = Math.Max(1, (int)Math.Round(banditSrc.Width * 0.94));
        int dh = Math.Max(1, (int)Math.Round(banditSrc.Height * 0.80));
        Bitmap outBmp = new Bitmap(dw, dh, PixelFormat.Format32bppArgb);
        for (int y = 0; y < dh; y++) {
            int sy = Math.Min(banditSrc.Height - 1, (y * banditSrc.Height) / dh);
            for (int x = 0; x < dw; x++) {
                int sx = Math.Min(banditSrc.Width - 1, (x * banditSrc.Width) / dw);
                Color c = banditSrc.GetPixel(sx, sy);
                if (c.A < 128) { outBmp.SetPixel(x, y, Color.Transparent); continue; }
                Color mapped = c;
                // Remap crimson hood/scarf -> dark moss/bark brown
                if (c.R > c.G + 25 && c.R > c.B + 25) {
                    mapped = c.R > 155 ? Hex("#6E4E38") : Hex("#3D2A22");
                }
                // Remap warm skin -> olive goblin green
                else if (c.R > 175 && c.G > 120 && c.B > 90 && c.R > c.B + 35) {
                    mapped = c.R > 215 ? Hex("#669448") : Hex("#446E3C");
                }
                outBmp.SetPixel(x, y, SnapPalette(Color.FromArgb(255, mapped.R, mapped.G, mapped.B)));
            }
        }
        return outBmp;
    }

    // TEMP Guardrail #5 Monster: Cavern Spider derived from enemy_boar_se/ne.png (dark slate chitin + amber stripe + crimson eyes)
    public static Bitmap BuildTempSpider(Bitmap boarSrc, bool isSE) {
        Bitmap scaled = ResizeAndQuantize(boarSrc, 38, 28);
        Bitmap outBmp = new Bitmap(scaled.Width, scaled.Height, PixelFormat.Format32bppArgb);
        for (int y = 0; y < scaled.Height; y++) {
            for (int x = 0; x < scaled.Width; x++) {
                Color c = scaled.GetPixel(x, y);
                if (c.A < 128) { outBmp.SetPixel(x, y, Color.Transparent); continue; }
                int lum = (c.R + c.G + c.B) / 3;
                Color mapped;
                if (lum < 45) mapped = Ink;
                else if (lum < 85) mapped = Hex("#34363C");
                else if (lum < 130) mapped = Hex("#4A4D50");
                else mapped = Hex("#6E706C");
                // Warm amber-gold stripe accent across upper back abdomen
                if (y > scaled.Height * 0.25 && y < scaled.Height * 0.45 && Math.Abs(x - scaled.Width * 0.45) <= 2 && lum >= 70) {
                    mapped = Hex("#EAB444");
                }
                outBmp.SetPixel(x, y, mapped);
            }
        }
        scaled.Dispose();
        if (isSE) {
            int ex = (int)(outBmp.Width * 0.72);
            int ey = (int)(outBmp.Height * 0.56);
            if (ex < outBmp.Width && ey < outBmp.Height) outBmp.SetPixel(ex, ey, Hex("#C24A44"));
            if (ex + 3 < outBmp.Width && ey < outBmp.Height) outBmp.SetPixel(ex + 3, ey, Hex("#C24A44"));
            if (ex + 1 < outBmp.Width && ey + 1 < outBmp.Height) outBmp.SetPixel(ex + 1, ey + 1, Hex("#F5F2E0"));
        }
        return outBmp;
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$structSheetPath = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9\cave_mining_spritesheet_h2_1798260830795.jpg"
$iconSheetPath   = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9\highland_items_sheet_4x2_1798260839267.jpg"
$floorSheetPath  = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9\cavern_slate_moss_sheet_1798260830630.jpg"
$paletteRefPath  = "c:\Users\tocot\Documents\Projects\FarmingVillage\docs\concept-art\palettes\palette_h2_clear_highland.jpg"

$spritesDir = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\sprites"
$iconsDir   = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\icons"
$terrainDir = "c:\Users\tocot\Documents\Projects\FarmingVillage\public\assets\terrain"
$qaPath     = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9\cave_assets_qa.png"

$structSheet = [System.Drawing.Bitmap]::FromFile($structSheetPath)
$iconSheet   = [System.Drawing.Bitmap]::FromFile($iconSheetPath)
$floorSheet  = [System.Drawing.Bitmap]::FromFile($floorSheetPath)

function Save-CaveSprite($sheet, $cols, $rows, $col, $row, $maxW, $maxH, $outPath) {
    $raw = [CaveAssetProcessor]::ExtractCellCropped($sheet, $cols, $rows, $col, $row)
    $fit = [CaveAssetProcessor]::ResizeAndQuantize($raw, $maxW, $maxH)
    $fit.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("Saved {0} ({1}x{2})" -f (Split-Path $outPath -Leaf), $fit.Width, $fit.Height)
    $raw.Dispose()
    return $fit
}

function Save-CaveIcon($sheet, $cols, $rows, $col, $row, $outPath) {
    $raw = [CaveAssetProcessor]::ExtractCellCropped($sheet, $cols, $rows, $col, $row)
    $ico = [CaveAssetProcessor]::FitIcon32($raw)
    $ico.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host ("Saved {0} (32x32)" -f (Split-Path $outPath -Leaf))
    $raw.Dispose()
    return $ico
}

# 1. Structures & Ores (1:1 human scale!)
$sMossy   = Save-CaveSprite $structSheet 4 2 0 0 178 148 "$spritesDir\cave_entrance_mossy.png"
$sCrag    = Save-CaveSprite $structSheet 4 2 1 0 196 158 "$spritesDir\cave_entrance_crag.png"
$sExit    = Save-CaveSprite $structSheet 4 2 2 0 132 118 "$spritesDir\cave_exit_arch.png"
$sWall    = Save-CaveSprite $structSheet 4 2 3 0  74  84 "$spritesDir\cave_wall_rock.png"
$sTorch   = Save-CaveSprite $structSheet 4 2 0 1  30  50 "$spritesDir\cave_torch.png"
$sSilver  = Save-CaveSprite $structSheet 4 2 1 1  52  44 "$spritesDir\silver_ore_node.png"
$sGold    = Save-CaveSprite $structSheet 4 2 2 1  52  44 "$spritesDir\gold_ore_node.png"
$sCrystal = Save-CaveSprite $structSheet 4 2 3 1  50  50 "$spritesDir\crystal_node.png"

# 2. Rare Item Icons (32x32)
$iSilOre   = Save-CaveIcon $iconSheet 4 2 0 0 "$iconsDir\icon_silver_ore.png"
$iSilBar   = Save-CaveIcon $iconSheet 4 2 1 0 "$iconsDir\icon_silver_ingot.png"
$iGldOre   = Save-CaveIcon $iconSheet 4 2 2 0 "$iconsDir\icon_gold_ore.png"
$iGldBar   = Save-CaveIcon $iconSheet 4 2 3 0 "$iconsDir\icon_gold_ingot.png"
$iCrystal  = Save-CaveIcon $iconSheet 4 2 0 1 "$iconsDir\icon_highland_crystal.png"
$iSlimeGel = Save-CaveIcon $iconSheet 4 2 1 1 "$iconsDir\icon_slime_gel.png"
$iSilk     = Save-CaveIcon $iconSheet 4 2 2 1 "$iconsDir\icon_spider_silk.png"
$iSilSword = Save-CaveIcon $iconSheet 4 2 3 1 "$iconsDir\icon_silver_sword.png"

# 3. Seamless Cavern Floor Swatches (128x128)
$tFloor     = [CaveAssetProcessor]::CropFloorSwatch($floorSheet, $false)
$tFloorMoss = [CaveAssetProcessor]::CropFloorSwatch($floorSheet, $true)
$tFloor.Save("$terrainDir\cave_floor.png", [System.Drawing.Imaging.ImageFormat]::Png)
$tFloorMoss.Save("$terrainDir\cave_floor_moss.png", [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Saved cave_floor.png & cave_floor_moss.png (128x128)"

# 4. Honest Guardrail #5 TEMP Palette-Locked Monster Sprites (awaiting image-gen quota reset!)
$gelRaw = [CaveAssetProcessor]::ExtractCellCropped($iconSheet, 4, 2, 1, 1)
$mSlimeSE = [CaveAssetProcessor]::BuildTempSlime($gelRaw, $true)
$mSlimeNE = [CaveAssetProcessor]::BuildTempSlime($gelRaw, $false)
$mSlimeSE.Save("$spritesDir\enemy_slime_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mSlimeNE.Save("$spritesDir\enemy_slime_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)
$gelRaw.Dispose()

$banditSE = [System.Drawing.Bitmap]::FromFile("$spritesDir\enemy_bandit_se.png")
$banditNE = [System.Drawing.Bitmap]::FromFile("$spritesDir\enemy_bandit_ne.png")
$mGoblinSE = [CaveAssetProcessor]::BuildTempGoblin($banditSE)
$mGoblinNE = [CaveAssetProcessor]::BuildTempGoblin($banditNE)
$mGoblinSE.Save("$spritesDir\enemy_goblin_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mGoblinNE.Save("$spritesDir\enemy_goblin_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)
$banditSE.Dispose(); $banditNE.Dispose()

$boarSE = [System.Drawing.Bitmap]::FromFile("$spritesDir\enemy_boar_se.png")
$boarNE = [System.Drawing.Bitmap]::FromFile("$spritesDir\enemy_boar_ne.png")
$mSpiderSE = [CaveAssetProcessor]::BuildTempSpider($boarSE, $true)
$mSpiderNE = [CaveAssetProcessor]::BuildTempSpider($boarNE, $false)
$mSpiderSE.Save("$spritesDir\enemy_spider_se.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mSpiderNE.Save("$spritesDir\enemy_spider_ne.png", [System.Drawing.Imaging.ImageFormat]::Png)
$boarSE.Dispose(); $boarNE.Dispose()
Write-Host "Saved TEMP cave monsters (slime, goblin, spider SE/NE)"

# 5. Concept Match QA Sheet (side-by-side vs palette_h2_clear_highland.jpg)
$qa = New-Object System.Drawing.Bitmap 1280, 740
$g = [System.Drawing.Graphics]::FromImage($qa)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$g.Clear([System.Drawing.Color]::FromArgb(30, 32, 36))

$font = New-Object System.Drawing.Font "Consolas", 11, [System.Drawing.FontStyle]::Bold
$white = [System.Drawing.Brushes]::Beige
$amber = [System.Drawing.Brushes]::Gold

$palRef = [System.Drawing.Bitmap]::FromFile($paletteRefPath)
$g.DrawImage($palRef, 20, 34, 340, 220)
$g.DrawString("REFERENCE: Clear-Sky Highland 40", $font, $amber, 20, 10)
$palRef.Dispose()

$g.DrawString("1:1 CAVE STRUCTURES & ORES (QUANTIZED)", $font, $amber, 385, 10)
$g.DrawImage($sMossy,   385, 40, $sMossy.Width, $sMossy.Height)
$g.DrawImage($sCrag,    585, 34, $sCrag.Width, $sCrag.Height)
$g.DrawImage($sExit,    800, 44, $sExit.Width, $sExit.Height)
$g.DrawImage($sWall,    955, 60, $sWall.Width, $sWall.Height)
$g.DrawImage($sTorch,  1050, 76, $sTorch.Width, $sTorch.Height)
$g.DrawImage($sSilver, 1095, 84, $sSilver.Width, $sSilver.Height)
$g.DrawImage($sGold,   1155, 84, $sGold.Width, $sGold.Height)
$g.DrawImage($sCrystal,1212, 78, $sCrystal.Width, $sCrystal.Height)

$g.DrawString("SEAMLESS CAVE FLOOR SWATCHES", $font, $amber, 20, 275)
$g.DrawImage($tFloor,      20, 300, 160, 160)
$g.DrawImage($tFloorMoss, 195, 300, 160, 160)

$g.DrawString("RARE CAVE ICONS (2x PREVIEW)", $font, $amber, 385, 275)
$icons = @($iSilOre,$iSilBar,$iGldOre,$iGldBar,$iCrystal,$iSlimeGel,$iSilk,$iSilSword)
for ($i = 0; $i -lt $icons.Length; $i++) {
    $g.DrawImage($icons[$i], 385 + $i * 80, 310, 64, 64)
}

$g.DrawString("TEMP MONSTER PLACEHOLDERS (2x - awaiting 429 image-gen quota reset)", $font, $amber, 385, 415)
$g.DrawImage($mSlimeSE,  390, 455, $mSlimeSE.Width * 2, $mSlimeSE.Height * 2)
$g.DrawImage($mSlimeNE,  480, 455, $mSlimeNE.Width * 2, $mSlimeNE.Height * 2)
$g.DrawImage($mGoblinSE, 580, 445, $mGoblinSE.Width * 2, $mGoblinSE.Height * 2)
$g.DrawImage($mGoblinNE, 680, 445, $mGoblinNE.Width * 2, $mGoblinNE.Height * 2)
$g.DrawImage($mSpiderSE, 790, 455, $mSpiderSE.Width * 2, $mSpiderSE.Height * 2)
$g.DrawImage($mSpiderNE, 890, 455, $mSpiderNE.Width * 2, $mSpiderNE.Height * 2)

$g.DrawString("Slime SE/NE", $font, $white, 395, 540)
$g.DrawString("Goblin SE/NE (TEMP)", $font, $white, 580, 540)
$g.DrawString("Spider SE/NE (TEMP)", $font, $white, 790, 540)

$g.Dispose()
$qa.Save($qaPath, [System.Drawing.Imaging.ImageFormat]::Png)
$qa.Dispose()

$structSheet.Dispose(); $iconSheet.Dispose(); $floorSheet.Dispose()
Write-Host "QA sheet saved to $qaPath"
