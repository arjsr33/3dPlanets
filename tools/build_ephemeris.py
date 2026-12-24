"""Refit JPL DE440 to a compact, browser-readable table. Requires numpy and jplephem."""
import hashlib
from pathlib import Path
import struct
import sys

import numpy as np
from jplephem.spk import SPK

# https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440.bsp
kernel = Path(sys.argv[1])
if hashlib.sha256(kernel.read_bytes()).hexdigest() != 'a4ce9bf9b3282becc9f4b2ac3cebe03a2ae7599981aabd7265fd8482fff7c4b5':
    raise ValueError('Expected the 2020-12-21 DE440 kernel')
spk = SPK.open(str(kernel))
start = 2378496.5  # 1800-01-01 TDB
end = 2470172.5    # 2051-01-01 TDB
eps = np.deg2rad(84381.448 / 3600)
s, c = np.sin(eps), np.cos(eps)
rotation = np.array([[1, 0, 0], [0, c, s], [0, -s, c]])
# System barycenters 1–9 and Moon relative to Earth, in ecliptic J2000 km.
def reference(target, t):
    if target == 301:
        delta = spk[3, 301].compute(t) - spk[3, 399].compute(t)
    else:
        delta = spk[0, target].compute(t) - spk[0, 10].compute(t)
    return rotation @ delta

# Earth is displaced from EMB by this fraction of the Earth–Moon vector.
fraction = np.linalg.norm(spk[3, 399].compute(start)) / np.linalg.norm(reference(301, start))
output = bytearray(struct.pack('<4s3d', b'DE44', start, end, fraction))
# target, segment days, coefficients per axis. Clenshaw evaluation in JS.
for target, days, n in [(1, 16, 16), (2, 48, 12), (3, 48, 12), (4, 80, 12),
                        (5, 160, 10), (6, 160, 10), (7, 160, 10), (8, 160, 10),
                        (9, 160, 10), (301, 8, 13)]:
    centers = np.arange(start, end, days) + days / 2
    theta = (np.arange(n) + 0.5) * np.pi / n
    weights = np.cos(np.outer(theta, np.arange(n))) * (2 / n)
    weights[:, 0] *= 0.5
    jd = centers[:, None] + np.cos(theta) * (days / 2)
    samples = reference(target, jd.ravel()).reshape(3, -1, n)
    coeffs = (samples @ weights).astype('<f4')
    # Check between interpolation nodes and at both ends of every segment.
    grid = np.linspace(-1, 1, 17)
    check = centers[:, None] + grid * (days / 2)
    exact = reference(target, check.ravel()).reshape(3, -1, len(grid))
    estimate = coeffs @ np.polynomial.chebyshev.chebvander(grid, n - 1).T
    worst = np.linalg.norm(estimate - exact, axis=0).max()
    print(target, 'max sampled residual (km)', worst)
    if worst > (0.5 if target == 301 else 2e-7 * np.linalg.norm(exact, axis=0).min()):
        raise ValueError('Increase polynomial order or shorten intervals')
    output.extend(struct.pack('<4I', target, days, n, len(centers)))
    output.extend(coeffs.transpose(1, 0, 2).tobytes())
spk.close()
(Path(__file__).resolve().parents[1] / 'textures' / 'de440.bin').write_bytes(output)
