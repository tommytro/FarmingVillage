Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;

public static class MiningAssetBuilder {
    static Color Hex(string h) { return ColorTranslator.FromHtml(h); }

    // Strict Clear-Sky Highland 40 iron/slate/rust/specular colors (ZERO off-palette colors!)
    static readonly Color Ink         = Hex("#1E2024");
    static readonly Color SlateDark   = Hex("#34363C");
    static readonly Color SlateMid    = Hex("#4A4D50");
    static readonly Color StoneMid    = Hex("#6E706C");
    static readonly Color StoneLight  = Hex("#9E9C8E");
    static readonly Color StoneCream  = Hex("#CFCBB6");
    static readonly Color Ivory       = Hex("#F5F2E0");

    // Iron ore metallic hematite rust-ochre + forged pewter-iron silver accents from Clear-Sky Highland 40
    static readonly Color OreShadow   = Hex("#542826");
    static readonly Color OreRustDark = Hex("#843E34");
    static readonly Color OreRustMid  = Hex("#B45E4A");
    static readonly Color OreRustHi   = Hex("#D6886E");
    static readonly Color OreAmber    = Hex("#BD7E26");
    static readonly Color OreIronDark = Hex("#585856");
    static readonly Color OreIronHi   = Hex("#CFCBB6");

    static bool IsGreenMoss(Color c) {
        return c.A > 128 && (c.G > c.R + 8 && c.G > c.B + 8 && c.G >= 55);
    }

    static bool IsDarkOutline(Color c) {
        double lum = 0.299 * c.R + 0.587 * c.G + 0.114 * c.B;
        return lum < 44;
    }

    /// <summary>
    /// Derives a palette-locked Clear-Sky Highland 40 Iron Ore Deposit sprite directly from our
    /// approved reference-locked boulder_cluster.png (horizontally flipped for a distinct silhouette,
    /// deepened into dense iron-bearing highland slate, with moss seams transformed into protruding
    /// metallic rust-iron & steel-blue ore veins + crisp daylight ivory specular glints).
    /// </summary>
    public static Bitmap BuildIronOreNode(Bitmap boulder) {
        int w = boulder.Width;
        int h = boulder.Height;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);

        // Pass 1: Flip horizontally + deepen stone to dense iron-slate + convert moss seams into ore veins
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                Color src = boulder.GetPixel(w - 1 - x, y);
                if (src.A < 128) {
                    dst.SetPixel(x, y, Color.FromArgb(0, 0, 0, 0));
                    continue;
                }

                if (IsDarkOutline(src)) {
                    dst.SetPixel(x, y, Ink);
                    continue;
                }

                if (IsGreenMoss(src)) {
                    double lum = 0.299 * src.R + 0.587 * src.G + 0.114 * src.B;
                    // Sunlit upper-left ore facets gleam with warm oxidized iron + crisp ivory glint
                    if (lum >= 132) {
                        dst.SetPixel(x, y, ((x + y) % 5 == 0) ? Ivory : OreRustHi);
                    } else if (lum >= 104) {
                        dst.SetPixel(x, y, OreRustMid);
                    } else if (lum >= 76) {
                        dst.SetPixel(x, y, OreRustDark);
                    } else {
                        dst.SetPixel(x, y, OreShadow);
                    }
                    continue;
                }

                // Deepen limestone rock body into dense dark highland ironstone
                double sl = 0.299 * src.R + 0.587 * src.G + 0.114 * src.B;
                if (sl >= 175) {
                    dst.SetPixel(x, y, StoneLight);
                } else if (sl >= 132) {
                    dst.SetPixel(x, y, StoneMid);
                } else if (sl >= 90) {
                    dst.SetPixel(x, y, SlateMid);
                } else {
                    dst.SetPixel(x, y, SlateDark);
                }
            }
        }

        // Pass 2: Carve crisp 1px dark ironstone crevices around ore seams & embed 3 gleaming ore nuggets on rock faces
        // Helper to stamp a hand-placed Clear-Sky Highland 40 iron ore nugget cluster onto solid rock pixels
        Action<int, int, bool> stampOreChunk = (cx, cy, includeSteel) => {
            int[,] pat = new int[,] {
                { 0, 1, 1, 0, 0 },
                { 1, 4, 3, 2, 1 },
                { 1, 3, 2, 5, 1 },
                { 0, 1, 2, 1, 0 }
            };
            for (int dy = 0; dy < 4; dy++) {
                for (int dx = 0; dx < 5; dx++) {
                    int code = pat[dy, dx];
                    if (code == 0) continue;
                    int px = cx + dx - 2;
                    int py = cy + dy - 2;
                    if (px < 1 || py < 1 || px >= w - 1 || py >= h - 1) continue;
                    if (dst.GetPixel(px, py).A < 128) continue;
                    Color col = Ink;
                    if (code == 1) col = OreShadow;
                    else if (code == 2) col = includeSteel ? OreIronDark : OreRustDark;
                    else if (code == 3) col = includeSteel ? OreIronHi : OreRustMid;
                    else if (code == 4) col = Ivory;
                    else if (code == 5) col = OreRustHi;
                    dst.SetPixel(px, py, col);
                }
            }
        };

        // Main boulder front-center iron vein + right flank metallic seam + lower pebble glint
        stampOreChunk(27, 23, false);
        stampOreChunk(37, 27, true);
        stampOreChunk(15, 29, false);
        stampOreChunk(31, 13, true);

        return dst;
    }

    /// <summary>
    /// Derives palette-locked Raw Iron Ore icon (24x24) & world pickup (18x18) directly from our
    /// approved reference-locked icon_stone.png / pickup_stone.png, flipping & embedding rich
    /// metallic iron-rust + steel-blue chunks with daylight ivory glints.
    /// </summary>
    public static Bitmap BuildIronOreIcon(Bitmap stoneBmp) {
        int w = stoneBmp.Width;
        int h = stoneBmp.Height;
        Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);

        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                Color src = stoneBmp.GetPixel(w - 1 - x, y);
                if (src.A < 128) {
                    dst.SetPixel(x, y, Color.FromArgb(0, 0, 0, 0));
                    continue;
                }
                if (IsDarkOutline(src)) {
                    dst.SetPixel(x, y, Ink);
                    continue;
                }
                double lum = 0.299 * src.R + 0.587 * src.G + 0.114 * src.B;
                // Map the rock chunk into dense ironstone slate with gleaming iron-oxide & steel facets
                bool inUpperOre = (x >= w * 0.38 && x <= w * 0.68 && y >= h * 0.20 && y <= h * 0.48);
                bool inLeftOre  = (x >= w * 0.18 && x <= w * 0.44 && y >= h * 0.46 && y <= h * 0.72);
                bool inRightOre = (x >= w * 0.56 && x <= w * 0.80 && y >= h * 0.50 && y <= h * 0.74);

                if (inUpperOre || inLeftOre || inRightOre) {
                    if (lum >= 168) {
                        dst.SetPixel(x, y, Ivory);
                    } else if (lum >= 136) {
                        dst.SetPixel(x, y, inRightOre ? OreIronHi : OreRustHi);
                    } else if (lum >= 104) {
                        dst.SetPixel(x, y, inRightOre ? OreIronDark : OreRustMid);
                    } else if (lum >= 72) {
                        dst.SetPixel(x, y, OreRustDark);
                    } else {
                        dst.SetPixel(x, y, OreShadow);
                    }
                } else {
                    if (lum >= 165) dst.SetPixel(x, y, StoneLight);
                    else if (lum >= 122) dst.SetPixel(x, y, StoneMid);
                    else if (lum >= 82) dst.SetPixel(x, y, SlateMid);
                    else dst.SetPixel(x, y, SlateDark);
                }
            }
        }
        return dst;
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

$root = "c:\Users\tocot\Documents\Projects\FarmingVillage"
$artDir = "C:\Users\tocot\.gemini\antigravity\brain\49698651-fe37-4673-98cd-f9bca33ab6b9"

$boulderPath = Join-Path $root "public\assets\sprites\boulder_cluster.png"
$ironNodeOut = Join-Path $root "public\assets\sprites\iron_ore_node.png"

$iconStonePath   = Join-Path $root "public\assets\icons\icon_stone.png"
$iconIronOut     = Join-Path $root "public\assets\icons\icon_iron_ore.png"
$pickupStonePath = Join-Path $root "public\assets\sprites\pickup_stone.png"
$pickupIronOut   = Join-Path $root "public\assets\sprites\pickup_iron_ore.png"

$bBoulder = [System.Drawing.Bitmap]::FromFile($boulderPath)
$bIronNode = [MiningAssetBuilder]::BuildIronOreNode($bBoulder)
$bIronNode.Save($ironNodeOut, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved iron_ore_node.png ({0}x{1})" -f $bIronNode.Width, $bIronNode.Height)

$bIconStone = [System.Drawing.Bitmap]::FromFile($iconStonePath)
$bIconIron = [MiningAssetBuilder]::BuildIronOreIcon($bIconStone)
$bIconIron.Save($iconIronOut, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved icon_iron_ore.png ({0}x{1})" -f $bIconIron.Width, $bIconIron.Height)

$bPickupStone = [System.Drawing.Bitmap]::FromFile($pickupStonePath)
$bPickupIron = [MiningAssetBuilder]::BuildIronOreIcon($bPickupStone)
$bPickupIron.Save($pickupIronOut, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("Saved pickup_iron_ore.png ({0}x{1})" -f $bPickupIron.Width, $bPickupIron.Height)

# MANDATORY 1:1 SIDE-BY-SIDE CONCEPT MATCH QA SHEET (Guardrail #4!)
$conceptRaw = [System.Drawing.Bitmap]::FromFile((Join-Path $root "docs\concept-art\palettes\palette_h2_clear_highland.jpg"))
$concept1x = New-Object System.Drawing.Bitmap(672, 378)
$cg = [System.Drawing.Graphics]::FromImage($concept1x)
$cg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$cg.DrawImage($conceptRaw, 0, 0, 672, 378)
$cg.Dispose(); $conceptRaw.Dispose()

$tGrass = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\terrain\forest_grass.png"))
$sHero  = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\sprites\hero_se.png"))
$bIconPick = [System.Drawing.Bitmap]::FromFile((Join-Path $root "public\assets\icons\icon_pickaxe.png"))

$qa1x = New-Object System.Drawing.Bitmap(424, 180)
$qg = [System.Drawing.Graphics]::FromImage($qa1x)
$qg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half

# Left: 1x concept art reference crop
$qg.DrawImage($concept1x, [System.Drawing.Rectangle]::new(0, 0, 200, 180), [System.Drawing.Rectangle]::new(240, 140, 200, 180), [System.Drawing.GraphicsUnit]::Pixel)
$divBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#1E2024"))
$qg.FillRectangle($divBrush, 200, 0, 4, 180)
$divBrush.Dispose()

# Right: 1x live-scale mining assets on real forest grass beside hero
$rx = 204
$qg.DrawImage($tGrass, $rx, 0, 160, 160)
$qg.DrawImage($tGrass, $rx + 160, 0, 160, 160)
$qg.DrawImage($tGrass, $rx, 160, 160, 160)
$qg.DrawImage($tGrass, $rx + 160, 160, 160, 160)

$qg.DrawImage($sHero,      $rx + 18,  46)
$qg.DrawImage($bBoulder,   $rx + 74,  38)
$qg.DrawImage($bIronNode,  $rx + 144, 38)
$qg.DrawImage($bPickupStone, $rx + 88, 100)
$qg.DrawImage($bPickupIron,  $rx + 158, 100)

# Dark UI bar preview at bottom for the 3 mining icons (Pickaxe, Highland Stone, Raw Iron Ore)
$uiBg = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml("#1E2024"))
$qg.FillRectangle($uiBg, $rx + 46, 134, 128, 34)
$uiBg.Dispose()
$qg.DrawImage($bIconPick,  $rx + 56,  139)
$qg.DrawImage($bIconStone, $rx + 96,  139)
$qg.DrawImage($bIconIron,  $rx + 136, 139)
$qg.Dispose()

# Upscale 3x nearest-neighbor for crystal-clear pixel QA inspection
$qa3x = New-Object System.Drawing.Bitmap(($qa1x.Width * 3), ($qa1x.Height * 3))
$qg3 = [System.Drawing.Graphics]::FromImage($qa3x)
$qg3.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
$qg3.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$qg3.DrawImage($qa1x, 0, 0, $qa3x.Width, $qa3x.Height)
$qg3.Dispose()

$qaPath = Join-Path $artDir "mining_concept_match_qa.png"
$qa3x.Save($qaPath, [System.Drawing.Imaging.ImageFormat]::Png)
Write-Host ("1:1 Mining Concept Match QA saved: {0}" -f $qaPath)

foreach ($b in @($bBoulder, $bIronNode, $bIconStone, $bIconIron, $bPickupStone, $bPickupIron, $bIconPick, $tGrass, $sHero, $concept1x, $qa1x, $qa3x)) {
    $b.Dispose()
}
