import unittest
import hashlib
from pathlib import Path
import tempfile
from unittest.mock import patch
import zipfile
import numpy as np
from PIL import Image
from trial_handball_ball import decode_predictions, letterbox, select_frames
from fetch_handball_ball_model import inspect_checkpoint


class BallTrialTests(unittest.TestCase):
    def test_checkpoint_inspection_checks_bytes_and_never_executes_pickle(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'test.pt'
            with zipfile.ZipFile(path, 'w') as archive:
                archive.writestr('model/data.pkl', b'cultralytics.nn.tasks\nDetectionModel\n.')
            raw = path.read_bytes()
            with patch('fetch_handball_ball_model.SIZE', len(raw)), patch('fetch_handball_ball_model.SHA256', hashlib.sha256(raw).hexdigest()):
                report = inspect_checkpoint(path)
                self.assertFalse(report['executed'])
                self.assertEqual(report['globals'], ['ultralytics.nn.tasks.DetectionModel'])
                path.write_bytes(raw[:-1] + bytes([raw[-1] ^ 1]))
                with self.assertRaisesRegex(ValueError, 'SHA256'):
                    inspect_checkpoint(path)

    def test_checkpoint_dynamic_globals_are_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'test.pt'
            with zipfile.ZipFile(path, 'w') as archive:
                archive.writestr('model/data.pkl', b'\x80\x04\x93.')
            raw = path.read_bytes()
            with patch('fetch_handball_ball_model.SIZE', len(raw)), patch('fetch_handball_ball_model.SHA256', hashlib.sha256(raw).hexdigest()):
                with self.assertRaisesRegex(ValueError, 'dynamic'):
                    inspect_checkpoint(path)

    def test_sampling_keeps_exact_evidence_and_endpoints(self):
        frames = [{'frame_index': i, 'source_pts': 27000+i*1536} for i in range(67)]
        selected = select_frames(frames, 12)
        self.assertEqual(len(selected), 12)
        self.assertIs(selected[0], frames[0])
        self.assertIs(selected[-1], frames[-1])
        self.assertEqual(len({row['frame_index'] for row in selected}), 12)
        for invalid in (0, 68, True):
            with self.assertRaises(ValueError):
                select_frames(frames, invalid)

    def test_centered_letterbox_inverts_to_normalized_original_geometry(self):
        tensor, geometry = letterbox(Image.new('RGB', (1280, 720), (255, 0, 0)))
        self.assertEqual(tensor.shape, (1, 3, 800, 800))
        self.assertEqual(tensor.dtype, np.float32)
        np.testing.assert_allclose(tensor[0, :, 400, 400], [1, 0, 0])
        # Full image appears at x=0..800,y=175..625 inside centered padding.
        prediction = np.array([[[400], [400], [800], [450], [.8]]])
        candidates = decode_predictions(prediction, geometry, 1280, 720)
        np.testing.assert_allclose(candidates[0]['box'], [0, 0, 1, 1])
        self.assertEqual(candidates[0]['status'], 'unreviewed')

    def test_duplicate_invalid_and_padding_boxes_do_not_create_extra_balls(self):
        prediction = np.array([[[400, 401, 400, 400, 10, np.nan],
                                [400, 401, 400, 400, 10, 400],
                                [20, 20, 20, 20, 10, 20],
                                [20, 20, 20, -10, 10, 20],
                                [.8, .7, .1, .9, .9, .9]]])
        candidates = decode_predictions(prediction, (.625, .625, 0, 175), 1280, 720)
        self.assertEqual(len(candidates), 1)
        self.assertAlmostEqual(candidates[0]['confidence'], .8)
        with self.assertRaisesRegex(ValueError, 'single-class'):
            decode_predictions(np.zeros((1, 84, 1)), (1, 1, 0, 0), 800, 800)


if __name__ == '__main__':
    unittest.main()
