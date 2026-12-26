# Data, images and software credits

The [MIT licence](LICENSE) covers original Cosmos3D code. A public download or a citation alone does not grant redistribution rights. Preserve embedded attribution, notices and source-specific terms, including when reusing generated indexes, previews or tiles. No endorsement by any institution is implied.

## Solar System

- Moon rotation periods are approximate. [NASA’s Phoebe sequence](https://science.nasa.gov/photojournal/phoebe-rotation-movie/) gives 9 h 16 min. [Kiss et al. (2016)](https://arxiv.org/abs/1601.02395) report 11.594 ± 0.017 h for Nereid. [Weaver et al. (2016), Table 2](https://pages.astro.umd.edu/~dphamil/research/reprints/WeaBuiBur16.pdf#page=4) give New Horizons periods in days for Styx (3.24 ± 0.07), Nix (1.829 ± 0.009), Kerberos (5.31 ± 0.10) and Hydra (0.4295 ± 0.0008). These are scalar period estimates. Pole orientations and starting longitudes are illustrative. Other detailed regular moons use an assumed synchronous spin. [Hyperion’s tumbling](https://science.nasa.gov/saturn/moons/hyperion/) and spins missing from the extended catalogue are left unmodeled.

- [NASA/JPL Solar System Dynamics](https://ssd.jpl.nasa.gov/) and [NAIF](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/) supply DE440 and orbital references. The project refits positions and splits them into browser-sized tables. See [the converter](tools/build_ephemeris.py), [time conversion](src/ephemeris.ts) and [satellite elements and physical parameters](src/catalogues/satellites.ts).
- [Solar System Scope](https://www.solarsystemscope.com/textures/) supplies planet, Earth cloud and night, ring and Sun textures. Maps were resized and encoded for the web under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [DAMIT](https://astro.troja.mff.cuni.cz/projects/damit/) asteroid models credit the individual model authors. Retain their source references and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) terms for adapted data. Additional small-body and satellite references appear in [the catalogue](src/catalog.ts) and [appearance records](src/appearance.ts).
- NASA mission, USGS, ESA and partner materials have individual credits. Read the [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) and [ESA terms](https://www.esa.int/Terms_and_conditions) before reusing images, especially third-party material. Moving storms, plasma, stellar surfaces and black hole close-ups include simulations.

## Stars, black holes and galaxies

- [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/), operated by Caltech under contract with NASA, supplies the [PSCompPars subset](src/catalogues/exoplanets.ts) with known system distances.
- The [black hole catalogue](src/catalogues/black-holes.ts) includes Laura Olivera-Nieto’s 2026 MIT notice and [publication reference](https://arxiv.org/abs/2607.06360). Retain that notice. Derived depth estimates appear separately from measured distances.
- Individual survey references and image mappings appear in [distant stars](src/distant-stars.ts), [Local Group](src/local-group.ts) and [Virgo](src/virgo.ts). Some close-ups request remote imagery from [CDS](https://cds.unistra.fr/), the [Legacy Surveys](https://www.legacysurvey.org/acknowledgment/) or [SDSS](https://www.sdss.org/). Follow each survey’s acknowledgement and usage requirements.
- Kourkchi & Tully (2017), [nearby groups](https://cdsarc.cds.unistra.fr/viz-bin/cat/J/ApJ/843/16), and Tully (2015), [2MASS groups](https://cdsarc.cds.unistra.fr/viz-bin/cat/J/AJ/149/171), via CDS/VizieR. The [cosmic catalogue](src/catalogues/cosmic-catalog.ts) includes selected groups, integrated velocity traces and PGC cross-identifications adapted from Mattia Verga’s [OpenNGC](https://github.com/mattiaverga/OpenNGC). Adapted OpenNGC data, including generated cross-identifications, remain under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Large-scale structure

- The [Sloan catalogue](src/catalogues/survey-catalog.ts) records sampling, coordinate transforms and selections from Liivamägi et al. (2012) and Tempel et al. (2012). See [SDSS data access and acknowledgements](https://www.sdss.org/) and [placement references](src/placement.ts).
- [ESA and the Planck Collaboration](https://www.esa.int/Science_Exploration/Space_Science/Planck), SMICA R3 via [CDS HiPS](https://alasky.cds.unistra.fr/PLANCK/R3/CMB-smica-R3/). The derived temperature grid remains under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [converter](tools/build_horizon.py) documents resampling and the separate Sloan DR16Q quasar selection. Preserve the source terms for each dataset.

## Software

Orbitron by The Orbitron Project Authors is distributed under the [SIL Open Font License 1.1](vendor/orbitron.css). React, React DOM, Three.js and other packages retain their upstream licences. See [locked versions](package-lock.json) and the notices shipped with each package.

These credits identify source families and known terms. They are not a rights clearance for every inherited asset. For corrections or missing credits, [open an issue](https://github.com/arjsr33/cosmos3d/issues) with the file or object URL and the relevant source.
