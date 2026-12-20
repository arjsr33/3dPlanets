# Solar System Explorer

[Open the interactive solar system](https://arjsr33.github.io/3dPlanets/)

Select a planet, its label, or its name in the panel to fly in. Drag the globe to rotate it or select **Auto spin**. Zoom with the wheel, pinch gesture, + and − buttons, or keyboard. Choose **Info** for more details and **← System** or Escape to go back.

**H** hides or restores the controls. While hidden, moving the pointer or tapping brings the screen buttons back for 2.5 seconds. **F** toggles fullscreen where the browser supports it. Space pauses the simulation, R resets it, and 1, 2 and 3 select camera views.

## Model and scale

- The planet details include [JPL's satellite counts](https://ssd.jpl.nasa.gov/sats/discovery.html) as checked in December 2026.
- [JPL's approximate planetary positions](https://ssd.jpl.nasa.gov/planets/approx_pos.html) supply the orbital elements and rates from Table 1, fitted for 1800–2050. The browser clock at page load sets the starting epoch, using UTC as an approximation to TDB. The Earth marker uses the Earth–Moon barycenter.
- The simulation holds the fitted ellipse at that epoch and solves Kepler's equation as time advances. It omits subsequent gravitational perturbations and is intended for visualization. One real second advances one Earth day at 1×. Individual speed sliders can intentionally move planets out of sync. Reset restores the starting epoch.
- **True distances** uses a common scale of one scene unit per astronomical unit. **Compact** changes the semimajor axis of each orbit for readability while retaining its eccentricity, orientation, phase and period. Both views enlarge the Sun and planets for visibility.
- The globes use equatorial and polar radii, axial tilts and rotation periods from the [NASA planetary fact sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/). The overview illustrates the tilt and spin without reconstructing exact pole directions or prime meridians. Close-ups use a fixed viewing light and independent rotation for exploring the surface.
- Planet, Earth cloud and night maps, Saturn ring and Sun textures are by [Solar System Scope](https://www.solarsystemscope.com/textures/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Maps were resized and encoded for the web. These are static, color-adjusted maps. They do not show current cloud or storm conditions.

## Development

Run `python3 -m http.server 5501` in the repository and open [localhost](http://localhost:5501/). No build step is needed. Use HTTP for local texture development. Opening the HTML directly uses the hosted texture directory because browsers restrict local WebGL image loading.

Run `node --test tests/orbits.test.js` to compare the positions with stored [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) vectors and check orbit geometry and periodicity.
