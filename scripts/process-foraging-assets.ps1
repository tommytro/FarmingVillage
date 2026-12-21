Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;

public static class ForagingAssetBuilder {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }

    static readonly Color Ink       = Hex("#1E2024");
    static readonly Color SoilDark  = Hex("#503B2E");
    static readonly Color SoilMid   = Hex("#7E644C");
    static readonly Color DirtBase  = Hex("#B4A078");
    static readonly Color LeafDark  = Hex("#2E4E38");
    static readonly Color LeafMid   = Hex("#446E3C");
    static readonly Color LeafLight = Hex("#669448");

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

    /// <summary>
    /// Creates `berry_bush_empty.png` directly from approved `berry_bush.png`, replacing warm red/amber
    /// berry pixels cleanly with neighboring Highland foliage pixels so picked bushes stay 100% cohesive!
    /// </summary>
    public static Bitmap BuildEmptyBerryBush(Bitmap bush) {
        int w = bush.Width, h = bush.Height;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        bool[,] isBerry = new bool[w, h];

        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                Color c = bush.GetPixel(x, y);
                dst.SetPixel(x, y, c);
                if (c.A > 128 && c.R > c.G + 10 && c.R > 68) {
                    isBerry[x, y] = true;
                }
            }
        }

        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                if (!isBerry[x, y]) continue;
                // Sample nearest non-berry foliage pixel
                Color replacement = (y > h * 0.62) ? LeafDark : (y < h * 0.35) ? LeafLight : LeafMid;
                for (int r = 1; r <= 3; r++) {
                    bool found = false;
                    for (int dy = -r; dy <= r && !found; dy++) {
                        for (int dx = -r; dx <= r && !found; dx++) {
                            int nx = x + dx, ny = y + dy;
                            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                            if (isBerry[nx, ny]) continue;
                            Color nc = bush.GetPixel(nx, ny);
                            if (nc.A > 128 && nc.G > nc.R + 6) {
                                replacement = nc;
                                found = true;
                            }
                        }
                    }
                    if (found) break;
                }
                dst.SetPixel(x, y, replacement);
            }
        }
        return dst;
    }

    /// <summary>
    /// Creates a grounded 1x `planted_sapling.png` by seating our approved 24x24 `icon_sapling.png`
    /// cleanly inside a tiny 2:1 Highland freshly-planted soil mound.
    /// </summary>
    public static Bitmap BuildPlantedSapling(Bitmap iconSapling) {
        int w = 28, h = 28;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        // Tiny 2:1 freshly planted soil mound right at the sapling's roots (y=21..26)
        double cx = 13.5, cy = 23.0, rx = 8.5, ry = 3.8;
        for (int y = 18; y < h; y++) {
            for (int x = 3; x < w - 3; x++) {
                double d = Math.Sqrt(Math.Pow((x - cx) / rx, 2) + Math.Pow((y - cy) / ry, 2));
                if (d > 1.05) continue;
                if (d > 0.84) dst.SetPixel(x, y, Ink);
                else if (y < cy && x < cx + 2) dst.SetPixel(x, y, SoilMid);
                else if (y < cy + 1 && ((x + y) % 4 == 0)) dst.SetPixel(x, y, DirtBase);
                else dst.SetPixel(x, y, SoilDark);
            }
        }
        // Layer approved icon_sapling.png cleanly above the mound
        int ox = 2, oy = 1;
        for (int y = 0; y < iconSapling.Height; y++) {
            for (int x = 0; x < iconSapling.Width; x++) {
                Color c = iconSapling.GetPixel(x, y);
                if (c.A > 128 && ox + x < w && oy + y < h) {
                    dst.SetPixel(ox + x, oy + y, c);
                }
            }
        }
        return dst;
    }

    /// <summary>
    /// Creates a mid-growth `young_tree.png` (~52px tall) cleanly downscaled with outline preservation
    /// directly from approved `forest_woodland.png`, quantized to Clear-Sky Highland 40.
    /// </summary>
    public static Bitmap BuildYoungTree(Bitmap woodland, int targetH) {
        double scale = (double)targetH / woodland.Height;
        int tw = Math.Max(1, (int)Math.Round(woodland.Width * scale));
        Bitmap dst = new Bitmap(tw, targetH, PixelFormat.Format32bppArgb);
        for (int oy = 0; oy < targetH; oy++) {
            int iy0 = Math.Max(0, (int)Math.Floor(oy / scale));
            int iy1 = Math.Min(woodland.Height, Math.Max(iy0 + 1, (int)Math.Ceiling((oy + 1) / scale)));
            for (int ox = 0; ox < tw; ox++) {
                int ix0 = Math.Max(0, (int)Math.Floor(ox / scale));
                int ix1 = Math.Min(woodland.Width, Math.Max(ix0 + 1, (int)Math.Ceiling((ox + 1) / scale)));
                int total = 0, dark = 0;
                List<Color> samples = new List<Color>();
                for (int y = iy0; y < iy1; y++)
                    for (int x = ix0; x < ix1; x++) {
                        total++;
                        Color c = woodland.GetPixel(x, y);
                        if (c.A > 128) {
                            samples.Add(c);
                            if (0.299 * c.R + 0.587 * c.G + 0.114 * c.B < 52) dark++;
                        }
                    }
                if (samples.Count * 100 < total * 36 || samples.Count == 0) continue;
                if (dark * 100 >= samples.Count * 38) {
                    dst.SetPixel(ox, oy, Ink);
                    continue;
                }
                samples.Sort((a, b) => (a.R * 299 + a.G * 587 + a.B * 114).CompareTo(b.R * 299 + b.G * 587 + b.B * 114));
                dst.SetPixel(ox, oy, SnapPalette(samples[samples.Count / 2]));
            }
        }
        return dst;
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"

$bBush = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\berry_bush.png"))
$bEmptyBush = [ForagingAssetBuilder]::BuildEmptyBerryBush($bBush)
$bEmptyBush.Save((Join-Path $root "public\assets\sprites\berry_bush_empty.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved berry_bush_empty.png ({0}x{1})" -f $bEmptyBush.Width, $bEmptyBush.Height)

$bIconSap = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\icons\icon_sapling.png"))
$bPlanted = [ForagingAssetBuilder]::BuildPlantedSapling($bIconSap)
$bPlanted.Save((Join-Path $root "public\assets\sprites\planted_sapling.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved planted_sapling.png ({0}x{1})" -f $bPlanted.Width, $bPlanted.Height)

$bWoodland = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\forest_woodland.png"))
$bYoung = [ForagingAssetBuilder]::BuildYoungTree($bWoodland, 58)
$bYoung.Save((Join-Path $root "public\assets\sprites\young_tree.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved young_tree.png ({0}x{1})" -f $bYoung.Width, $bYoung.Height)

# 1:1 Concept Match QA Sheet
$tGrass = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\terrain\forest_grass.png"))
$sHero  = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\hero_se.png"))
$qa1x = New-Object System.Drawing.Bitmap(260, 110)
$qg = [System.Drawing.Graphics]::FromImage($qa1x)
$qg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg.DrawImage($tGrass, 0, 0, 160, 160)
$qg.DrawImage($tGrass, 160, 0, 160, 160)
$qg.DrawImage($sHero,      10,  28)
$qg.DrawImage($bBush,      62,  44)
$qg.DrawImage($bEmptyBush, 118, 44)
$qg.DrawImage($bPlanted,   174, 56)
$qg.DrawImage($bYoung,     206, 26)
$qg.Dispose()

$qa3x = New-Object System.Drawing.Bitmap(($qa1x.Width * 3), ($qa1x.Height * 3))
$qg3 = [System.Drawing.Graphics]::FromImage($qa3x)
$qg3.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg3.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$qg3.DrawImage($qa1x, 0, 0, $qa3x.Width, $qa3x.Height)
$qg3.Dispose()
$qa3x.Save((Join-Path $artDir "foraging_planting_qa.png"), [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host "Saved foraging_planting_qa.png"

foreach ($b in @($bBush, $bEmptyBush, $bIconSap, $bPlanted, $bWoodland, $bYoung, $tGrass, $sHero, $qa1x, $qa3x)) { $b.Dispose() }
