# Pi Craft

Pi Craft is a crisp, fast 3D block sandbox game. You can walk around rolling hills, sandy beaches, lakes, and oak trees, then break blocks and build anything you like.

It is a custom lightweight game made for fun. It is **not** official Minecraft (Java) and it is **not** Luanti. It runs in a web browser with plain WebGL, so it stays small and quick, including on a Raspberry Pi.

Play it here: https://ruralraven.github.io/pi-craft/

## Play on a Raspberry Pi

1. Open **Chromium** on your Raspberry Pi.
2. Go to https://ruralraven.github.io/pi-craft/
3. Click **PLAY**.
4. Press **F11** to make the game fullscreen.
5. If the game feels slow, click **Quality** in the top-right and choose **Pi Lite**.

### Quality choices

| Choice | Best for | How far you can see |
| --- | --- | --- |
| **Pi Lite** | Raspberry Pi 3 or an older Pi | 3 chunks around you |
| **Balanced** | Raspberry Pi 4 / 5 and most computers (default) | 4 chunks around you |
| **High** | Faster computers | 5 chunks around you |

The little box in the top-left shows your position and FPS (frames per second). Higher FPS means smoother play. Press **F3** or the **FPS** button to hide or show it.

## Controls

| Action | Keyboard / mouse | Touch |
| --- | --- | --- |
| Move | **W A S D** | Arrow pad on the left |
| Look | Click the game to lock the mouse. You can also **drag** to look, or use the **arrow keys**. | Drag on the right side |
| Jump | **Space** | **Jump** |
| Sprint | **Shift** | — |
| Fly | **F**, or double-tap **Space**. **Space** goes up. **C** or **Q** goes down. | **Fly** and **Down** |
| Break a block | **Left click**, or **X** / **Z** | **Break**, or tap the world |
| Place a block | **Right click**, or **E** / **R** | **Place** |
| Pick a hotbar slot | **1–9** or the scroll wheel | Tap a hotbar slot |
| All blocks | **B** or **I** | **Blocks** button |
| Menu | **Esc** or **P** | **☰** button |

The black outline shows the block you are pointing at.

## What is in the world

- Rolling grass hills, sandy beaches, blue lakes, oak trees, and snowy mountain peaks far away
- Underground stone, dirt, caves, and coal, gold, and diamond ore
- Bedrock at the very bottom
- 18 block types, including glass, bricks, glowstone, and torch blocks
- Day, Sunset, Night, and a slow Day/Night cycle. Glowstone and torch blocks stay bright at night.
- Your broken and placed blocks save automatically in the browser
- **New World (Reset)** in the menu makes a brand-new world with a new seed

## Play offline on a Raspberry Pi

If you already opened the game once, your browser may keep it. To keep a copy yourself:

1. Download this project as a ZIP from GitHub and unzip it.
2. Open a terminal in the unzipped folder.
3. Run:

```bash
python3 -m http.server 8000
```

4. In Chromium, open the address shown by that command on the same Pi.
5. Press **F11** for fullscreen.

The game has no downloads from other websites, so it can run offline after the files are on the Pi.

## For tinkerers

- Pure WebGL1 and plain JavaScript modules. No libraries.
- The world is split into chunks that are 16 × 64 × 16 blocks.
- Only visible block faces are drawn.
- Lighting on corners (ambient occlusion) and face shading are baked into the mesh, so drawing stays cheap.
- Textures are a 16×16 pixel-art atlas drawn by the game when it starts.

Run the logic tests with:

```bash
node tools/voxel_test.mjs
```

