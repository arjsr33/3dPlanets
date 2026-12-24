"""Convert the public Planck HiPS tiles and DR16Q catalogue to the two sky buffers."""
from pathlib import Path
import sys

import numpy as np
from astropy import units as u
from astropy.coordinates import SkyCoord
from astropy.cosmology import Planck18
from astropy.io import fits
from astropy_healpix import HEALPix
from scipy.integrate import cumulative_trapezoid

textures = Path(__file__).resolve().parents[1] / 'textures'


def temperature_grid(folder):
    # ESA and the Planck Collaboration, SMICA R3 via CDS (ODbL 1.0).
    # https://alasky.cds.unistra.fr/PLANCK/R3/CMB-smica-R3/Norder1/Dir0/Npix{0..47}.fits
    # Undo the nested HEALPix bit interleaving within each order-1 tile.
    p = np.arange(256 ** 2)
    x = sum(((p >> (2 * k)) & 1) << k for k in range(8))
    y = sum(((p >> (2 * k + 1)) & 1) << k for k in range(8))
    sky = np.concatenate([fits.getdata(folder / f'Npix{i}.fits')[255 - x, y] for i in range(48)])
    sky *= 1e6
    if not np.isfinite(sky).all():
        raise ValueError('Incomplete Planck sky')
    healpix = HEALPix(nside=512, order='nested')
    width, height = 3072, 1536
    grid = np.empty((height, width))
    longitude = (np.arange(width) + .5) * 360 / width
    for j in range(0, height, 48):
        latitude = (np.arange(j, j + 48) + .5) * 180 / height - 90
        grid[j:j + 48] = healpix.interpolate_bilinear_lonlat(
            longitude[None, :] * u.deg, latitude[:, None] * u.deg, sky)
    return np.clip(np.rint(grid / 3) + 128, 0, 255).astype('u1')


def quasars(tsv):
    # Lyke et al. 2020, SDSS DR16Q. Preserve the VizieR row order.
    # https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=VII/289/dr16q&-out.max=unlimited&-out=RAJ2000,DEJ2000,z
    with tsv.open() as source:
        for line in source:
            if line.startswith('----------'):
                break
        rows = np.loadtxt(source, delimiter='\t', converters={2: lambda v: float(v.strip() or '-1')})
    if len(rows) != 750414:
        raise ValueError('Expected the complete DR16Q catalogue')
    good = rows[(rows[:, 2] > 0) & (rows[:, 2] <= 7.1)]
    ra, dec, z = good[np.random.default_rng(2018).choice(len(good), 125000, replace=False)].T
    axes = SkyCoord(ra=ra * u.deg, dec=dec * u.deg).galactic.cartesian
    grid = np.linspace(0, 7.1, 71001)
    distances = cumulative_trapezoid(Planck18.hubble_distance.to_value(u.Glyr) /
                                     Planck18.efunc(grid), grid, initial=0)
    directions = np.stack([-axes.y.value, axes.z.value, -axes.x.value], axis=1)
    return np.rint(directions * np.interp(z, grid, distances)[:, None] * 1000).astype('<i2')


if __name__ == '__main__':
    temperature_grid(Path(sys.argv[1])).tofile(textures / 'planck-smica.bin')
    quasars(Path(sys.argv[2])).tofile(textures / 'dr16q.bin')
