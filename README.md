# Pi Craft (v3.1)

Pi Craft is a crisp, fast 3D block sandbox game built with plain WebGL1 and zero external downloads, tuned to run smoothly in Chromium on a **Raspberry Pi** as well as desktop and mobile browsers.

It is a custom lightweight game made for fun. It is **not** official Minecraft (Java) and it is **not** Luanti.

Play it live here: https://ruralraven.github.io/pi-craft/

## What's New in v3.1

- **Tool Durability:** Wooden (59), Stone (131), Iron (250), and Diamond (1561) pickaxes, axes, and shovels wear down as you mine in Survival with a green → yellow → red durability bar, durability tooltip, and a crisp break snap sound when they wear out. (Creative tools never break!)
- **4 Difficulty Levels:** Choose **Peaceful**, **Easy**, **Normal** (default), or **Hard** on the Title Screen or Pause Menu. Peaceful disables hunger drain, adds gentle heart regeneration, and keeps nights enemy-free. Easy, Normal, and Hard spawn kid-safe bouncy **Green Slime Cubes** and glowing **Purple Night Cubes** at night that you can bonk for Coal, Iron, Apples, and XP!
- **XP Bar & Levels:** Classic green XP bar and level number above the hotbar — earn XP by mining ores, smelting in the Furnace, crafting tools/tables/furnaces, and popping night slimes, with a cheerful level-up chime.
- **Immediate Smooth Mouse Look & 32×32 Detailed World:** Move your mouse up/down/left/right to look smoothly right away (with sensitivity & Invert Y controls), 32×32 pixel textures, flowers, mushrooms, pumpkins, mossy boulders, torch flames & smoke, ground contact shadows, sprint & landing dust puffs, compass facing (**N / E / S / W**), detailed animals, and true 3D voxel held tools.

## Core Features

- **Survival Mode (default):** Start empty-handed and gather everything yourself! Punch trees to collect logs, craft Planks, Sticks, and a Crafting Table, make Wooden → Stone → Iron → Diamond tools, mine ores, smelt Iron & Gold in a Furnace, and keep your **10 Hearts** and **10 Hunger** drumsticks full by eating Apples from tree leaves.
- **Creative Mode:** Switch to Creative on the Title or Pause menu for unlimited blocks, instant break, and flying.
- **3D First-Person Hand & Held Items:** Walk bobbing, sprint FOV boost, swing animations, and 3D held blocks/tools.
- **Mining Cracks & Spinning Item Drops:** Blocks crack as you mine them and pop into spinning 3D cubes that magnetize into your inventory when you walk near.
- **2×2 & 3×3 Crafting + Furnace Smelting:** Both interactive crafting grids and one-click Quick-Craft recipe cards.
- **Richer World & Atmosphere:** Drifting blocky clouds, orbiting square Sun & Moon, twinkling stars, warm Torch & Glowstone block lighting, animated water shimmer, Oak / Birch / Spruce trees, Tall Grass, Red Poppies, Dandelions, and Sugar Cane.
- **Friendly Blocky Animals:** Sheep, Cows, Pigs, and Chickens wander around, hop ledges, and bounce happily with hearts when booped.
- **Audio + Peaceful Piano:** Material sound effects plus an optional Peaceful Piano toggle (`🎵`).

## Play on a Raspberry Pi

1. Open **Chromium** on your Raspberry Pi.
2. Go to https://ruralraven.github.io/pi-craft/
3. Pick **Survival** (default) or **Creative**, then click **PLAY**.
4. Press **F11** for fullscreen.
5. If frames dip on a Pi 3 or older Pi, switch **Quality** in the top-right to **Pi Lite** (render radius 3, DPR 1.0, fewer mobs & clouds).

### Quality Presets

| Choice | Best for | Render radius |
| --- | --- | --- |
| **Pi Lite** | Raspberry Pi 3 / older Pi | 3 chunks (7×7) |
| **Balanced** | Raspberry Pi 4 / 5 & laptops (default) | 4 chunks (9×9) |
| **High** | Desktop GPUs | 5 chunks (11×11) |

## Controls

| Action | Keyboard / Mouse | Touch |
| --- | --- | --- |
| Move | **W A S D** | Left arrow pad |
| Look | Click to lock mouse, **drag**, or **Arrow keys** | Drag right side |
| Jump | **Space** | **Jump** |
| Sprint | **Shift** | — |
| Mine / Boop animal | Hold **Left click**, or **X** / **Z** | **Mine** / tap |
| Place / Use Table or Furnace / Eat Apple | **Right click**, or **E** / **R** | **Use** |
| Inventory & Crafting | **I**, **B**, or **Tab** | **Craft** button |
| Hotbar slot | **1–9** or scroll wheel | Tap hotbar |
| Creative Fly | **F** or double-tap **Space** (**Space** up, **C** / **Q** down) | **Fly** / **Down** |
| Pause Menu / FPS | **Esc** or **P** / **F3** | **☰** / **FPS** |

## Play Offline on a Raspberry Pi

1. Download this repository as a ZIP from GitHub and unzip it.
2. Open a terminal inside the unzipped folder and run:

```bash
python3 -m http.server 8000
```

3. Open the address printed by that command in Chromium on the same Pi and press **F11** for fullscreen.

## Run Logic Tests

```bash
node tools/voxel_test.mjs
```
