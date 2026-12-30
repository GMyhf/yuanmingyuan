"""Small offline regression tests for the V17.5 light pass. No MP4 input required."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from studio import W, H, np, pack_delta, rgb
from media import FPS, SHOTS, length
from canvas import maps
from optics import process
from review import COUNT, ORDER, START, roi, panels, PW, PH, TOP, SIZE0
from relief import raster
from silk import fixtures
from headlight import geom
from run import validate_motion, arguments
from check import check_files


def neutral_frame(level=72):
    return (
        np.full((H, W), level, "u1"),
        np.full((H // 2, W // 2), 128, "u1"),
        np.full((H // 2, W // 2), 128, "u1"),
    )


class TestStudy(unittest.TestCase):
    def test_depth_and_occlusion(self):
        points = np.array(
            [
                [0.0, 0.0, 3.0],
                [4.0, 0.0, 3.0],
                [0.0, 4.0, 3.0],
                [0.0, 0.0, 1.0],
                [4.0, 0.0, 1.0],
                [0.0, 4.0, 1.0],
            ]
        )
        samples = np.array([[1.0, 0.0, 0.0, 1.0]] * 3 + [[0.0, 0.25, 1.0, 0.75]] * 3)
        faces = np.array([[0, 1, 2], [3, 4, 5]])
        for order in (faces, faces[::-1]):
            result = raster(points, order, samples, (0, 0, 6, 6), sub=3)
            np.testing.assert_allclose(result[1, 1], [0.0, 0.1875, 0.75, 0.75], atol=1.0e-5)
            self.assertEqual(float(result[5, 5].sum()), 0.0)

    def test_native_bounds(self):
        self.assertEqual((W, H, FPS), (1920, 804, 24))
        self.assertEqual(COUNT, 660)
        self.assertEqual(sum(length(n) for n in SHOTS), 708)
        for n in ORDER:
            for t in range(START[n], length(n)):
                left, top, right, bottom = roi(n, t)
                self.assertTrue(0.0 <= left < right <= W and 0.0 <= top < bottom <= H)
                if n in (21, 22):
                    for x, y, w, h, i, j in fixtures(n, t):
                        self.assertTrue(left < x < right and top < y < bottom)

    def test_light_dissolve(self):
        a = neutral_frame()
        self.assertIs(process(a, 4, 35), a)

    def test_sewn_edge(self):
        for t in (36, 48, 95, 150, 167):
            _, _, _, _, _, _, pts = maps(4, t)
            self.assertEqual(pts.shape, (97, 2))
            self.assertTrue((np.diff(pts[:, 0]) > 0.0).all())
            self.assertTrue((pts[:, 1] > 362.0).all() and (pts[:, 1] < 416.0).all())

    def test_tile_order(self):
        from surface import tile, still_stone

        self.assertFalse(still_stone().flags.writeable)
        base = np.full((H, W, 3), 64.0, dtype="f4")
        before, other, after = base.copy(), base.copy(), base.copy()
        tile(before, 21, 46)
        tile(other, 21, 98)
        tile(after, 21, 46)
        np.testing.assert_array_equal(before, after)

    def test_assets(self):
        check_files()
        xyz, tri = geom()
        self.assertEqual(xyz.shape[1], 3)
        self.assertEqual(tri.shape[1], 3)
        self.assertTrue(np.isfinite(xyz).all())
        self.assertTrue(0 <= tri.min() <= tri.max() < len(xyz))

    def test_time_independent_silk(self):
        from silk import shade

        # Sample the same geometry before and after changing the dimmer time.
        v = np.full((H, W, 3), [231.0, 160.0, 94.0], dtype="f4")
        a = v.copy()
        shade(a, 21, 47)
        b = v.copy()
        shade(b, 21, 97)
        self.assertFalse(np.array_equal(a, b))
        shade(v, 21, 47)
        np.testing.assert_array_equal(a, v)

    def test_native_yuv_identity(self):
        a = neutral_frame()
        a[1][:] = 111
        a[2][:] = 169
        z = rgb(a)
        for native, out in zip(a, pack_delta(a, z, z), strict=True):
            np.testing.assert_array_equal(native, out)

    def test_panel_sides(self):
        for n in ORDER:
            out = panels(n, START[n], neutral_frame(27), neutral_frame(185))
            self.assertTrue(np.all(out[0][TOP : TOP + PH, :PW] == 27))
            self.assertTrue(np.all(out[0][TOP : TOP + PH, -PW:] == 185))
            self.assertEqual(out[0].shape, SIZE0[::-1])

    def test_refuse_unrelated_motion(self):
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            report = folder / "report.json"
            for data in (
                {"version": "V17.4", "source_sha256": "hash"},
                {"version": "V17.5", "source_sha256": "another"},
                {"version": "V17.5", "source_sha256": "hash", "shots": {"4": {}}},
            ):
                report.write_text(json.dumps(data), "utf-8")
                with self.assertRaises(ValueError):
                    validate_motion(folder, "hash", [21])

    def test_existing_output_protected(self):
        import io

        with tempfile.TemporaryDirectory() as name:
            argv = ["run.py", "--source", "unused", "--out", name]
            with patch("sys.argv", argv), patch("sys.stderr", new=io.StringIO()) as err:
                with self.assertRaises(SystemExit):
                    arguments()
                self.assertIn("new output directory", err.getvalue())


if __name__ == "__main__":
    unittest.main(verbosity=2)
