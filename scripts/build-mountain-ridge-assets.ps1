Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

public static class MountainRidgeBuilder {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }
    static readonly Color Ink = Hex("#1E2024");

    // Strict Clear-Sky Highland 40 palette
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

    static byte Clamp(double v) {
        if (v < 0) return 0;
        if (v > 255) return 255;
        return (byte)Math.Round(v);
    }

    static bool IsGreen(Color c) {
        return c.A >= 128 && c.G > c.R + 10 && c.G > c.B + 8;
    }

    // Nearest-neighbor blit with optional flipX, scale, and per-pixel tint function
    static void BlitNN(Bitmap dst, Bitmap src, int dx, int dy, int dw, int dh, bool flipX, Func<Color, int, int, Color> shader = null) {
        for (int y = 0; y < dh; y++) {
            int ty = dy + y;
            if (ty < 0 || ty >= dst.Height) continue;
            int sy = Math.Min(src.Height - 1, (int)((y + 0.5) * src.Height / dh));
            for (int x = 0; x < dw; x++) {
                int tx = dx + x;
                if (tx < 0 || tx >= dst.Width) continue;
                int sx = Math.Min(src.Width - 1, (int)((x + 0.5) * src.Width / dw));
                if (flipX) sx = src.Width - 1 - sx;
                Color c = src.GetPixel(sx, sy);
                if (c.A < 128) continue;
                if (shader != null) c = shader(c, tx, ty);
                if (c.A < 128) continue;
                dst.SetPixel(tx, ty, c);
            }
        }
    }

    // Neutral Highland limestone ramp matching cave_entrance_mossy (#34363C -> #4A4D50 -> #6E706C -> #9E9C8E -> #CFCBB6; ZERO brown snap!)
    static Color WarmLimestone(Color c, int tx, int ty, double brightness = 1.0) {
        if (c.R < 40 && c.G < 42 && c.B < 46) return Hex("#1E2024");
        if (IsGreen(c)) return SnapPalette(c);
        double lum = (c.R * 0.30 + c.G * 0.59 + c.B * 0.11) * brightness;
        if (lum < 48) return Hex("#34363C");
        if (lum < 78) return Hex("#4A4D50");
        if (lum < 112) return Hex("#6E706C");
        if (lum < 148) return Hex("#9E9C8E");
        return Hex("#CFCBB6");
    }

    // Cool Highland slate ramp matching cave_entrance_crag (#1E2024 -> #34363C -> #4A4D50 -> #585856 -> #6E706C -> #9E9C8E)
    static Color CoolSlate(Color c, int tx, int ty, double brightness = 1.0) {
        if (c.R < 38 && c.G < 40 && c.B < 44) return Hex("#1E2024");
        double lum = (c.R * 0.30 + c.G * 0.59 + c.B * 0.11) * brightness;
        if (IsGreen(c)) {
            return lum > 95 ? Hex("#325432") : Hex("#1E322C");
        }
        if (lum < 46) return Hex("#34363C");
        if (lum < 76) return Hex("#4A4D50");
        if (lum < 104) return Hex("#585856");
        if (lum < 134) return Hex("#6E706C");
        return Hex("#9E9C8E");
    }

    // Hash noise for organic mossy turf draping
    static double Hash(int x, int y, int s) {
        int h = x * 374761393 + y * 668265263 + s * 1442695041;
        h = (h ^ (h >> 13)) * 1274126177;
        h ^= (h >> 16);
        return (h & 0x7fffffff) / 2147483647.0;
    }

    // Drapes lush Highland moss along the top sunlit surface of rock pixels
    static void DrapeTopMoss(Bitmap bmp, int depthMin, int depthMax, int seed, double cutoffYFrac) {
        int w = bmp.Width, h = bmp.Height;
        int maxY = (int)(h * cutoffYFrac);
        for (int x = 1; x < w - 1; x++) {
            int topY = -1;
            for (int y = 0; y < maxY; y++) {
                if (bmp.GetPixel(x, y).A >= 128) { topY = y; break; }
            }
            if (topY < 0) continue;
            double n = Hash(x / 3, seed, 17);
            int d = depthMin + (int)Math.Round(n * (depthMax - depthMin));
            // Create organic mossy islands instead of uniform flat stripe
            if (Hash(x / 6, seed + 5, 31) < 0.22) d = Math.Max(2, d / 2);
            for (int dy = 1; dy <= d; dy++) {
                int py = topY + dy;
                if (py >= h) break;
                Color cur = bmp.GetPixel(x, py);
                if (cur.A < 128) break;
                if (dy == 1 || dy <= d * 0.45) {
                    bmp.SetPixel(x, py, Hash(x, py, seed) > 0.35 ? Hex("#72A44C") : Hex("#98C462"));
                } else if (dy < d) {
                    bmp.SetPixel(x, py, Hash(x, py, seed + 2) > 0.45 ? Hex("#4E7B3C") : Hex("#669448"));
                } else {
                    bmp.SetPixel(x, py, Hex("#325432"));
                }
            }
        }
    }

    // Crisp 1px #1E2024 outline + strict palette snap across entire opaque silhouette
    static Bitmap FinalizeOutlineAndPalette(Bitmap src) {
        int w = src.Width, h = src.Height;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                Color c = src.GetPixel(x, y);
                if (c.A < 128) continue;
                bool border = (x == 0 || y == 0 || x == w - 1 || y == h - 1 ||
                    src.GetPixel(x - 1, y).A < 128 || src.GetPixel(x + 1, y).A < 128 ||
                    src.GetPixel(x, y - 1).A < 128 || src.GetPixel(x, y + 1).A < 128);
                if (border) {
                    dst.SetPixel(x, y, Ink);
                } else {
                    dst.SetPixel(x, y, SnapPalette(Color.FromArgb(255, c.R, c.G, c.B)));
                }
            }
        }
        return dst;
    }

    public static Bitmap RepairMossyEntrance(Bitmap orig, Bitmap wallRock, Bitmap boulder) {
        // Expand left by 26px (165x150) and rebuild a smooth rounded mossy hillside flank!
        Bitmap canvas = new Bitmap(165, 150, PixelFormat.Format32bppArgb);

        // 1. Rear limestone flank rock connecting organically to original's cropped left edge (x=26)
        BlitNN(canvas, wallRock, 8, 22, 62, 86, true, (c, x, y) => WarmLimestone(c, x, y, 0.96));
        // 2. Mid-left rounded mossy boulder cluster curving smoothly down-left
        BlitNN(canvas, boulder, 2, 72, 60, 52, true, (c, x, y) => c);
        // 3. Lower-left base boulders flaring softly outward into the ground
        BlitNN(canvas, boulder, 0, 102, 54, 44, false, (c, x, y) => c);
        BlitNN(canvas, boulder, 14, 108, 48, 40, true, (c, x, y) => c);

        // 4. Composite original cave entrance cleanly over the rebuilt shoulder
        BlitNN(canvas, orig, 26, 1, orig.Width, orig.Height, false, (c, x, y) => c);

        // 5. Stitch over the x=26..34 vertical join with organic mossy turf & stone tufts from the upper-left crest
        for (int y = 18; y < 136; y++) {
            for (int x = 18; x < 34; x++) {
                // Only touch near the seam or upper moss slope
                double seamDist = Math.Abs(x - 26);
                if (seamDist > 6) continue;
                Color cur = canvas.GetPixel(x, y);
                if (cur.A < 128) continue;
                // Sample mossy turf band across top crest (y=18..62) to seamlessly bridge straight cut
                if (y >= 20 && y <= 60) {
                    Color rightSample = orig.GetPixel(Math.Min(orig.Width - 1, 8 + (int)(Hash(x, y, 3) * 14)), Math.Min(orig.Height - 1, y));
                    if (IsGreen(rightSample) && Hash(x / 2, y / 2, 9) > 0.25) {
                        canvas.SetPixel(x, y, rightSample);
                    }
                } else if (y > 60 && y < 118 && seamDist <= 2 && Hash(x, y, 13) > 0.48) {
                    // Subtle rock pixel weave along lower stone seam
                    Color s = orig.GetPixel(Math.Min(orig.Width - 1, 4 + (int)(Hash(x, y, 21) * 8)), Math.Min(orig.Height - 1, y - 1));
                    if (s.A >= 128) canvas.SetPixel(x, y, s);
                }
            }
        }

        // 6. Softly drape natural moss along the rebuilt left crest (x=8..44) so it matches original top turf
        for (int x = 6; x < 48; x++) {
            int topY = -1;
            for (int y = 0; y < 90; y++) {
                if (canvas.GetPixel(x, y).A >= 128) { topY = y; break; }
            }
            if (topY < 0) continue;
            int d = 6 + (int)(Hash(x / 3, 41, 7) * 9);
            for (int dy = 1; dy <= d; dy++) {
                int py = topY + dy;
                if (py >= canvas.Height) break;
                Color cur = canvas.GetPixel(x, py);
                if (cur.A < 128) break;
                if (dy <= 3) canvas.SetPixel(x, py, Hash(x, py, 1) > 0.4 ? Hex("#72A44C") : Hex("#4E7B3C"));
                else if (dy <= d - 2) canvas.SetPixel(x, py, Hash(x, py, 2) > 0.45 ? Hex("#4E7B3C") : Hex("#325432"));
            }
        }

        return FinalizeOutlineAndPalette(canvas);
    }

    // Sculpt a rounded organic Highland mossy hill/crag summit using stacked boulder domes + limestone face
    public static Bitmap BuildMossyMountainCrag(Bitmap wallRock, Bitmap boulder) {
        Bitmap canvas = new Bitmap(168, 138, PixelFormat.Format32bppArgb);
        // Sculpted upper grassy/rocky summit dome from overlapping scaled rounded boulders (eliminates flat hexagon top!)
        BlitNN(canvas, boulder, 44, 6, 78, 56, false, (c, x, y) => WarmLimestone(c, x, y, 1.18));
        BlitNN(canvas, boulder, 18, 22, 76, 56, true, (c, x, y) => WarmLimestone(c, x, y, 0.98));
        BlitNN(canvas, boulder, 74, 24, 78, 56, false, (c, x, y) => WarmLimestone(c, x, y, 1.06));
        // Steep limestone rock face across mid-section (sampled strictly from vertical cliff band of wallRock!)
        BlitNN(canvas, wallRock, 8, 44, 72, 74, true, (c, x, y) => WarmLimestone(c, x, y, 0.94));
        BlitNN(canvas, wallRock, 86, 40, 74, 78, false, (c, x, y) => WarmLimestone(c, x, y, 1.04));
        BlitNN(canvas, wallRock, 36, 36, 94, 82, false, (c, x, y) => WarmLimestone(c, x, y, 1.12));
        // Re-cap the upper ridge seam with soft rounded mossy boulders so the skyline rolls naturally!
        BlitNN(canvas, boulder, 36, 12, 92, 54, false, (c, x, y) => WarmLimestone(c, x, y, 1.2));
        BlitNN(canvas, boulder, 16, 32, 68, 46, true, (c, x, y) => WarmLimestone(c, x, y, 1.0));
        BlitNN(canvas, boulder, 82, 34, 68, 44, false, (c, x, y) => WarmLimestone(c, x, y, 1.08));
        // Organic mossy talus boulders flaring across the foot of the hillside
        BlitNN(canvas, boulder, 0, 78, 66, 54, true);
        BlitNN(canvas, boulder, 100, 80, 66, 52, false);
        BlitNN(canvas, boulder, 34, 84, 72, 52, false);
        BlitNN(canvas, boulder, 68, 82, 70, 52, true);

        // Lush Highland moss cap rolling naturally across the upper hillside crest
        DrapeTopMoss(canvas, 10, 26, 73, 0.62);

        return FinalizeOutlineAndPalette(canvas);
    }

    // Sculpt a dramatic tapered dark-slate Highland mountain ridge peak (no flat-top cylinder!)
    public static Bitmap BuildSlateMountainCrag(Bitmap wallRock, Bitmap boulder) {
        Bitmap canvas = new Bitmap(174, 148, PixelFormat.Format32bppArgb);
        // Sculpted jagged upper crag peak from stacked offset angular boulders
        BlitNN(canvas, boulder, 54, 4, 66, 54, false, (c, x, y) => CoolSlate(c, x, y, 1.16));
        BlitNN(canvas, boulder, 30, 22, 72, 56, true, (c, x, y) => CoolSlate(c, x, y, 0.94));
        BlitNN(canvas, boulder, 74, 24, 74, 58, false, (c, x, y) => CoolSlate(c, x, y, 1.08));
        // Steep slate cliff face across mid-section
        BlitNN(canvas, wallRock, 6, 48, 76, 80, true, (c, x, y) => CoolSlate(c, x, y, 0.88));
        BlitNN(canvas, wallRock, 92, 42, 76, 84, false, (c, x, y) => CoolSlate(c, x, y, 0.98));
        BlitNN(canvas, wallRock, 36, 38, 98, 88, false, (c, x, y) => CoolSlate(c, x, y, 1.04));
        // Tapered crown crags hiding the flat cylinder top completely!
        BlitNN(canvas, boulder, 44, 14, 86, 56, true, (c, x, y) => CoolSlate(c, x, y, 1.14));
        BlitNN(canvas, boulder, 20, 38, 66, 48, false, (c, x, y) => CoolSlate(c, x, y, 0.92));
        BlitNN(canvas, boulder, 88, 36, 68, 50, true, (c, x, y) => CoolSlate(c, x, y, 1.05));
        // Heavy dark-slate talus base flaring naturally into the earth
        BlitNN(canvas, boulder, 0, 90, 68, 54, true, (c, x, y) => CoolSlate(c, x, y, 0.92));
        BlitNN(canvas, boulder, 104, 92, 68, 52, false, (c, x, y) => CoolSlate(c, x, y, 0.94));
        BlitNN(canvas, boulder, 36, 94, 74, 52, false, (c, x, y) => CoolSlate(c, x, y, 1.0));
        BlitNN(canvas, boulder, 72, 92, 72, 52, true, (c, x, y) => CoolSlate(c, x, y, 0.96));

        return FinalizeOutlineAndPalette(canvas);
    }

    public static void BuildQaSheet(
        string outPath,
        Bitmap mossyOrig,
        Bitmap mossyFixed,
        Bitmap cragEnt,
        Bitmap mtnMossy,
        Bitmap mtnSlate,
        Bitmap forestMoss
    ) {
        int W = 1040, H = 640;
        Bitmap sheet = new Bitmap(W, H, PixelFormat.Format32bppArgb);
        using (Graphics g = Graphics.FromImage(sheet)) {
            g.InterpolationMode = InterpolationMode.NearestNeighbor;
            g.PixelOffsetMode = PixelOffsetMode.Half;
            g.Clear(Hex("#24282C"));

            // Checker backdrop behind standalone sprites
            using (Brush light = new SolidBrush(Hex("#30363C"))) {
                g.FillRectangle(light, 20, 40, 1000, 210);
            }

            // Label helper
            using (Font f = new Font("Consolas", 11, FontStyle.Bold))
            using (Brush wb = new SolidBrush(Hex("#F5F2E0"))) {
                g.DrawString("BEFORE (cropped)", f, wb, 36, 14);
                g.DrawString("AFTER (165x150)", f, wb, 224, 14);
                g.DrawString("mountain_crag_mossy", f, wb, 460, 14);
                g.DrawString("mountain_crag_slate", f, wb, 730, 14);

                g.DrawImage(mossyOrig, 40, 62, mossyOrig.Width, mossyOrig.Height);
                g.DrawImage(mossyFixed, 220, 62, mossyFixed.Width, mossyFixed.Height);
                g.DrawImage(mtnMossy, 460, 74, mtnMossy.Width, mtnMossy.Height);
                g.DrawImage(mtnSlate, 730, 64, mtnSlate.Width, mtnSlate.Height);

                // Bottom row: Full composite mountain-backed mockups on real forest_moss ground!
                g.DrawString("MOCKUP: Mossy Grotto + Mountain Ridge", f, wb, 24, 272);
                g.DrawString("MOCKUP: Crag Cavern + Slate Mountain Ridge", f, wb, 540, 272);

                // Tile real forest_moss background
                for (int ty = 300; ty < 620; ty += forestMoss.Height) {
                    for (int tx = 20; tx < 500; tx += forestMoss.Width) {
                        int cw = Math.Min(forestMoss.Width, 500 - tx);
                        int ch = Math.Min(forestMoss.Height, 620 - ty);
                        g.DrawImage(forestMoss, new Rectangle(tx, ty, cw, ch), new Rectangle(0, 0, cw, ch), GraphicsUnit.Pixel);
                    }
                    for (int tx = 540; tx < 1020; tx += forestMoss.Width) {
                        int cw = Math.Min(forestMoss.Width, 1020 - tx);
                        int ch = Math.Min(forestMoss.Height, 620 - ty);
                        g.DrawImage(forestMoss, new Rectangle(tx, ty, cw, ch), new Rectangle(0, 0, cw, ch), GraphicsUnit.Pixel);
                    }
                }

                // Left mockup: Mossy ridge (left shoulder + right shoulder + center peak + cave entrance)
                g.DrawImage(mtnMossy, 290, 345, mtnMossy.Width, mtnMossy.Height);
                g.DrawImage(mtnMossy, 120, 375, mtnMossy.Width, mtnMossy.Height);
                g.DrawImage(mtnMossy, 195, 330, mtnMossy.Width, mtnMossy.Height);
                g.DrawImage(mossyFixed, 215, 415, mossyFixed.Width, mossyFixed.Height);

                // Right mockup: Slate ridge (rear peak + left/right shoulders + crag entrance)
                g.DrawImage(mtnSlate, 650, 315, mtnSlate.Width, mtnSlate.Height);
                g.DrawImage(mtnSlate, 800, 345, mtnSlate.Width, mtnSlate.Height);
                g.DrawImage(mtnSlate, 620, 365, mtnSlate.Width, mtnSlate.Height);
                g.DrawImage(cragEnt, 720, 410, cragEnt.Width, cragEnt.Height);
            }
        }
        sheet.Save(outPath, ImageFormat.Png);
        sheet.Dispose();
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$origPath = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9\scratch\cave_entrance_mossy_orig.png"
$mossyOrig = [System.Drawing.Bitmap]::FromFile($origPath)
$cragEnt = [System.Drawing.Bitmap]::FromFile("public\assets\sprites\cave_entrance_crag.png")
$wallRock = [System.Drawing.Bitmap]::FromFile("public\assets\sprites\cave_wall_rock.png")
$boulder = [System.Drawing.Bitmap]::FromFile("public\assets\sprites\boulder_cluster.png")
$forestMoss = [System.Drawing.Bitmap]::FromFile("public\assets\terrain\forest_moss.png")

$mossyFixed = [MountainRidgeBuilder]::RepairMossyEntrance($mossyOrig, $wallRock, $boulder)
$mtnMossy = [MountainRidgeBuilder]::BuildMossyMountainCrag($wallRock, $boulder)
$mtnSlate = [MountainRidgeBuilder]::BuildSlateMountainCrag($wallRock, $boulder)

$mossyFixed.Save("public\assets\sprites\cave_entrance_mossy.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mtnMossy.Save("public\assets\sprites\mountain_crag_mossy.png", [System.Drawing.Imaging.ImageFormat]::Png)
$mtnSlate.Save("public\assets\sprites\mountain_crag_slate.png", [System.Drawing.Imaging.ImageFormat]::Png)

$qaPath = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9\mountain_ridge_qa.png"
[MountainRidgeBuilder]::BuildQaSheet($qaPath, $mossyOrig, $mossyFixed, $cragEnt, $mtnMossy, $mtnSlate, $forestMoss)

Write-Host "Built cave_entrance_mossy ($($mossyFixed.Width)x$($mossyFixed.Height)), mountain_crag_mossy ($($mtnMossy.Width)x$($mtnMossy.Height)), mountain_crag_slate ($($mtnSlate.Width)x$($mtnSlate.Height))"

$mossyOrig.Dispose()
$cragEnt.Dispose()
$wallRock.Dispose()
$boulder.Dispose()
$forestMoss.Dispose()
$mossyFixed.Dispose()
$mtnMossy.Dispose()
$mtnSlate.Dispose()
