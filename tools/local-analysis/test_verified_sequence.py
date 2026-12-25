from fractions import Fraction
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from verified_sequence import extract,parse_timestamps


class TimestampTests(unittest.TestCase):
    def test_invalid_image_width_fails_before_accessing_source(self):
        for width in (True,0,-1,15,4097,640.0,'native'):
            with self.subTest(width=width),self.assertRaisesRegex(ValueError,'width'):
                extract('missing.mp4','unused-output',0,1000,image_width=width)

    def test_irregular_pts_and_nonzero_origin_are_preserved(self):
        log='config in time_base: 1/1000, frame_rate: 0/1\n'
        log+='\n'.join(f'n: {i} pts: {pts} pts_time: ignored' for i,pts in enumerate([7000,7120,7400]))
        base,frames=parse_timestamps(log,Fraction(7))
        self.assertEqual(base,'1/1000')
        self.assertEqual([f['video_ms'] for f in frames],[0,120,400])
    def test_incomplete_repeated_reversed_or_ambiguous_streams_fail(self):
        head='config in time_base: 1/1000, frame_rate: 25/1\n'
        for body in ['n: 1 pts: 0 pts_time: 0',
                     'n: 0 pts: 0 pts_time: 0\nn: 1 pts: 0 pts_time: 0',
                     'n: 0 pts: 200 pts_time: 0.2\nn: 1 pts: 100 pts_time: 0.1',
                     head+'n: 0 pts: 0 pts_time: 0','']:
            with self.subTest(body=body),self.assertRaises(ValueError):parse_timestamps(head+body,Fraction(0))

@unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'),'FFmpeg/FFprobe required')
class ExtractionTests(unittest.TestCase):
    def test_real_variable_frame_rate_decode_preserves_source_pts_without_duplicates(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);video=root/'vfr.mkv'
            subprocess.run([shutil.which('ffmpeg'),'-v','error','-nostdin','-f','lavfi','-i',
                'testsrc2=size=160x120:rate=25:duration=2',
                '-vf',"select=not(mod(n\\,3))*not(eq(n\\,24))+eq(n\\,26),setpts=PTS+7/TB",'-fps_mode','passthrough',
                '-c:v','ffv1',str(video)],check=True,capture_output=True,timeout=30)
            result=extract(video,root/'sample',200,1200,10)
            times=[f['video_ms'] for f in result['frames']]
            self.assertEqual(times,sorted(set(times)))
            self.assertTrue(all(200<=t<1200 for t in times),times)
            self.assertIn(1040,times) # actual irregular frame, not a nominal100ms grid
            self.assertTrue(result['decoded_pts_verified'])
            self.assertTrue(all((root/'sample'/f['image']).exists() for f in result['frames']))
            self.assertEqual(result['confirmed_events'],[])
            self.assertTrue(all((f['width'],f['height'])==(640,480) for f in result['frames']))
            native=extract(video,root/'native',200,1200,10,image_width=None)
            self.assertEqual([f['source_pts'] for f in native['frames']],
                             [f['source_pts'] for f in result['frames']])
            self.assertTrue(all((f['width'],f['height'])==(160,120) for f in native['frames']))
            self.assertEqual(native['frame_extraction']['resolution'],'native')
            self.assertIsNone(native['frame_extraction']['requested_width'])
            custom=extract(video,root/'custom',200,1200,10,image_width=320)
            self.assertTrue(all((f['width'],f['height'])==(320,240) for f in custom['frames']))
            self.assertEqual([f['video_ms'] for f in custom['frames']],times)
            with self.assertRaises(ValueError):extract(video,root/'sample',200,1200)
    def test_wrong_source_hash_fails_before_creating_output(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);video=root/'input.mp4';video.write_bytes(b'not the expected file')
            with self.assertRaisesRegex(ValueError,'SHA256'):
                extract(video,root/'sample',0,1000,10,'0'*64)
            self.assertFalse((root/'sample').exists())

if __name__=='__main__':unittest.main()
