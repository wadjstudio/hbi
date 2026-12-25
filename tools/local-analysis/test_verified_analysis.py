import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from PIL import Image

from analyze_verified_sequence import verify_sequence
from build_verified_review import build


def fixture(root):
    (root/'frames').mkdir()
    image=root/'frames/one.jpg';Image.new('RGB',(160,120),'blue').save(image)
    digest=hashlib.sha256(image.read_bytes()).hexdigest()
    frame={'frame_index':0,'source_pts':7000,'video_ms':0.,'image':'frames/one.jpg',
           'image_sha256':digest,'width':160,'height':120}
    data={'schema':'sesen.verified-sequence.v1','status':'unreviewed','time_basis':'decoded-source-pts',
        'decoded_pts_verified':True,'start_ms':0,'end_ms':1000,'sample_hz_ceiling':10,
        'time_base':'1/1000','source':{'sha256':'a'*64,'stream_start_time':'7'},'frames':[frame],
        'confirmed_events':[]}
    manifest=root/'sequence.json';manifest.write_text(json.dumps(data),encoding='utf8')
    return manifest,data


class VerifiedAnalysisTests(unittest.TestCase):
    def test_manifest_cannot_relabel_decoded_pts_as_another_video_time(self):
        with tempfile.TemporaryDirectory() as folder:
            path,data=fixture(Path(folder));verify_sequence(path)
            data['frames'][0]['video_ms']=123
            path.write_text(json.dumps(data),encoding='utf8')
            with self.assertRaisesRegex(ValueError,'PTS'):verify_sequence(path)
    def test_changed_frame_is_rejected_even_with_unchanged_manifest(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);path,_=fixture(root)
            Image.new('RGB',(160,120),'red').save(root/'frames/one.jpg')
            with self.assertRaisesRegex(ValueError,'changed'):verify_sequence(path)
    def test_review_rejects_overlay_from_another_exact_sequence(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);path,data=fixture(root)
            analysis={**data,'schema':'sesen.verified-analysis.v1','sequence_sha256':'b'*64}
            result=root/'analysis.json';result.write_text(json.dumps(analysis),encoding='utf8')
            with self.assertRaisesRegex(ValueError,'bound'):build(path,result,root/'review.html')
            self.assertFalse((root/'review.html').exists())
    def test_review_rejects_shifted_box_frame_and_escapes_untrusted_text(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);path,data=fixture(root);_,digest=verify_sequence(path)
            analysis=copy.deepcopy(data);analysis.update(schema='sesen.verified-analysis.v1',sequence_sha256=digest)
            analysis['source']['name']='</script><script>alert(1)</script>'
            analysis['frames'][0].update(persons=[],ball_proposals=[],scene=0,cut_heuristic=False,
                court_candidate={'court_polygon':None})
            result=root/'analysis.json';result.write_text(json.dumps(analysis),encoding='utf8')
            build(path,result,root/'review.html')
            page=(root/'review.html').read_text(encoding='utf8')
            self.assertNotIn(analysis['source']['name'],page)
            self.assertIn('\\u003c/script\\u003e',page)
            analysis['frames'][0]['video_ms']=40
            result.write_text(json.dumps(analysis),encoding='utf8')
            with self.assertRaisesRegex(ValueError,'do not match'):build(path,result,root/'bad.html')
    def test_model_window_cannot_jump_to_an_unrelated_evidence_frame(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);path,data=fixture(root);_,digest=verify_sequence(path)
            analysis={**data,'schema':'sesen.verified-analysis.v1','sequence_sha256':digest}
            result=root/'analysis.json';result.write_text(json.dumps(analysis),encoding='utf8')
            basis={'source_sha256':data['source']['sha256'],'sequence_sha256':digest,
                'analysis_sha256':hashlib.sha256(result.read_bytes()).hexdigest()}
            foreign={**data['frames'][0],'frame_index':999}
            proposals={**basis,'schema':'sesen.temporal-vlm-evaluation.v1','confirmed_events':[],
                'windows':[{**basis,'status':'unreviewed','accuracy_measured':False,'confirmed_events':[],
                    'frames':[foreign]}]}
            vlm=root/'vlm.json';vlm.write_text(json.dumps(proposals),encoding='utf8')
            with self.assertRaisesRegex(ValueError,'evidence differs'):build(path,result,root/'bad.html',vlm)

if __name__=='__main__':unittest.main()
