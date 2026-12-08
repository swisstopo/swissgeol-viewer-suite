# Camera zoom and acceptance checks

## Cesium controller and dependency

[CameraControllerService](../ui/src/features/controls/camera-controller.service.ts)
constructs Cesium's stock `ScreenSpaceZoomCameraController`. Cesium handles
wheel and drag input, cursor and drag-anchor targeting, camera movement,
distance-based braking and damping. The viewer uses the controller's public
settings and `pickWorldPosition` callback.

The working copy pins Cesium 1.148.1 and `@cesium/engine` 26.7.0.
[The engine patch](../ui/patches/@cesium+engine+26.7.0.patch) applies the camera
controller changes from
[Cesium PR #14036](https://github.com/CesiumGS/cesium/pull/14036). The patched
controller JavaScript matches
[Cesium main at 3a48f70](https://github.com/CesiumGS/cesium/commit/3a48f70a49c555904e5f17b6357e626a2433bced).
The engine patch and
[the Cesium package patch](../ui/patches/cesium+1.148.1.patch)
also update the TypeScript declarations.

The `ui` package's `postinstall` applies those patches. On upgrade to a Cesium
release containing #14036, remove both patches, the engine override, the
`patch-package` dependency and its install commands in `package.json` and the
production Dockerfile. Regenerate the lockfile and run the acceptance checks
against a clean install.

## Viewer zoom configuration and underground navigation

[CameraControllerService](../ui/src/features/controls/camera-controller.service.ts)
enables cursor targeting with `usePointerPosition`, supplies the mouse
navigation bindings, and sets `zoomDistanceRatio` to `0.1` times the viewer's
navigation speed factor. **Shift + wheel** adjusts that factor. Wheel and
drag zoom stop 2 m short of the picked point using `minimumZoomDistance`.

The zoom controller uses `pickWorldPositionWithDepthBuffer` directly. It
selects rendered geometry, then tries a terrain ray, then falls back to the
ellipsoid. The ray accounts for the height of translucent Alpine terrain,
and the depth pick lets users zoom toward a visible subsurface model.

To descend through bare ground, focus the map and hold **E** or **Page Down**.
Hold **Q** or **Page Up** to ascend. Keyboard navigation moves the camera
vertically regardless of its tilt. Lower the background opacity to see the
terrain and models around the camera while underground.

The viewer also has separate fixes for
[translucent depth picking](../ui/src/cesium/patch-translucent-depth-pick.ts),
[legacy input after a flight](../ui/src/features/controls/patch-legacy-camera-controller.ts)
and [tilting through nadir](../ui/src/features/controls/patch-tilt-nadir-gimbal-lock.ts).

## Start the viewer

Start the stack from the repository root.

```sh
docker compose up
```

Open [the local viewer](http://localhost:8000/?lang=en) and dismiss the terms
dialog if it appears. Use 3D mode for the checks below. Run them in Chrome and
Firefox with a mouse, then repeat the wheel checks with a touchpad.

Run the targeted automated checks from the repository root.

```sh
cd ui
npm ci
npm run check
npm test -- camera-controller.service
```

## Zoom and underground navigation

| Check                                      | Steps and expected result                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zoom toward the cursor                     | Tilt until the horizon is visible. Point at a small building, borehole or other visible feature low and off-centre on the screen. Scroll in once. The pointed-at feature should stay under the cursor as it gets larger. Try a second target farther away. Each step should cover more distance when the target is far away and less as you get close.                                                                                                            |
| Hard flick and slow frames                 | Aim at bare terrain from [the Grindelwald test view](http://localhost:8000/?lang=en&lon=8.008&lat=46.624&elevation=1080&heading=354&pitch=-90) with the background opaque. Flick the wheel hard once and take your hands off. The camera should settle above the ground. Repeat while tiles are loading and with 6× CPU throttling in Chrome DevTools under Performance. Repeat against a 3D feature. The glide should never take the camera through the feature. |
| Translucent terrain and subsurface targets | Lower the background map opacity to about 25% and repeat the bare-terrain flick. It should settle above the visible surface. Enable a subsurface model and aim directly at a visible part of it. The zoom should follow the rendered model under the cursor.                                                                                                                                                                                                      |
| Keyboard descent                           | With the pointer over bare ground, confirm that repeated wheel or zoom-drag input settles above the surface. Focus the map, hold **E** or **Page Down** to descend and release to stop. Hold **Q** or **Page Up** to return above ground. Repeat with an opaque and a translucent background.                                                                                                                                                                     |
| Sky fallback                               | Tilt so the sky fills part of the viewport over Switzerland. Move the pointer onto the sky. A wheel-in gesture should move the camera forward and wheel-out should move it back. Test also with terrain disabled using `?ownterrain=false`.                                                                                                                                                                                                                       |
| Drag zoom and speed                        | In **Settings → Mouse Navigation**, try every profile. ESRI uses right drag for zoom. The other two profiles use middle drag. Start a zoom drag on an off-centre feature and check that it anchors where you pressed. Use Shift + wheel to adjust speed, then use the unmodified wheel and confirm the zoom sensitivity changes.                                                                                                                                  |

Repeat the hard-flick case with several 3D layers visible and record whether
the interaction remains responsive. The old custom controller cached depth
picks during a gesture. This version resolves the target again during zoom, so
tile-heavy scenes are the most relevant performance check. The standoff follows
the current pick. Some slow-frame tests near the surface ended underground, so
record any unexpected crossing when a mouse gesture changes the target.

## Related navigation checks

| Check                                | Steps and expected result                                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Firefox orbit and fly home           | With the ESRI profile, Ctrl + left-drag and middle-drag should orbit around the clicked point and show the axis marker. Click **Fly home** and repeat both gestures.                                                                                                                                                               |
| Tilt and input suspension            | Tilt through a straight-down view and back, then start an orbit one more time from the same point. Look for a heading flip or abrupt jump. Start and finish a drawing or slice operation, then confirm pan, zoom and orbit respond to a fresh gesture.                                                                             |
| Pan below terrain                    | Use [viewer #2082](https://github.com/swisstopo/swissgeol-viewer-suite/issues/2082). Drag the map toward you above and below the ground. The scene should follow the drag in both cases.                                                                                                                                           |
| Orbit pivot with translucent terrain | Use [viewer #2075](https://github.com/swisstopo/swissgeol-viewer-suite/issues/2075). Put the pointer over visible terrain with a model beneath it and orbit. Record whether the axis is on the terrain or the model. This exercises the viewer's orbit picker.                                                                     |
| Zoom to object                       | Use [viewer #2050](https://github.com/swisstopo/swissgeol-viewer-suite/issues/2050) with a tall shape such as Eclépens Seismic Shape or Mont Terri Main Fold. Click **Zoom to object** in its info box and check that the shape is visible and in front of the camera after the flight. This exercises the viewer's camera flight. |
