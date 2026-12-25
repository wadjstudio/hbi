import copy
import json
import unittest
from video_reasoning import bind_response,validate_response,response_schema

class ReasoningTests(unittest.TestCase):
    def test_generation_schema_cannot_name_unknown_frames_or_single_image_actions(self):
        self.assertEqual(response_schema([3])['properties']['actions']['maxItems'],0)
        self.assertEqual(response_schema([3,7])['properties']['actions']['items']['properties']['evidence_frames']['items']['enum'],[3,7])
        for ids in ([3,3],[7,3],[True],[]):
            with self.assertRaises(ValueError):response_schema(ids)
    def frames(self):return [{'frame_index':i,'video_ms':1000+i*100,'image_sha256':'a'*64} for i in range(3)]
    def response(self):return {'scene':'court_play','phase':'unknown','summary':'Insufficient evidence for a formation.',
        'actions':[{'kind':'possible_shot','evidence_frames':[0,2],'reason':'Hypothesis for review only.'}]}
    def test_binding_keeps_model_hypotheses_unreviewed_and_events_empty(self):
        result=bind_response(json.dumps(self.response()),self.frames(),'b'*64,'c'*64,'prompt')
        self.assertEqual(result['status'],'unreviewed');self.assertEqual(result['confirmed_events'],[])
        self.assertFalse(result['accuracy_measured']);self.assertEqual(len(result['prompt_sha256']),64)
    def test_binding_preserves_evidence_when_caller_edits_its_frames(self):
        frames=self.frames()
        result=bind_response(json.dumps(self.response()),frames,'b'*64,'c'*64,'prompt')
        frames[0]['video_ms']=99999;frames[0]['image_sha256']='d'*64
        self.assertEqual(result['frames'][0]['video_ms'],1000)
        self.assertEqual(result['frames'][0]['image_sha256'],'a'*64)
    def test_frame_indices_must_follow_source_time_order(self):
        frames=self.frames()
        for frame,index in zip(frames,(2,0,1)):frame['frame_index']=index
        with self.assertRaises(ValueError):validate_response(json.dumps(self.response()),frames)
    def test_invented_repeated_unordered_boolean_evidence_rejected(self):
        for ids in ([0,99],[0,0],[2,0],[False,2],[0]):
            data=self.response();data['actions'][0]['evidence_frames']=ids
            with self.assertRaises(ValueError):validate_response(json.dumps(data),self.frames())
    def test_non_play_cannot_generate_tactics(self):
        for scene in ('audience','close_up','unknown'):
            data=self.response();data['scene']=scene
            with self.assertRaises(ValueError):validate_response(json.dumps(data),self.frames())
            data['actions']=[];data['phase']='unknown';validate_response(json.dumps(data),self.frames())
    def test_real_gpu_action_without_evidence_is_rejected(self):
        # Actual Qwen3-VL-2B/T4 restricted-v2 output, 2026-10-30.
        # A plausible label must not bypass the evidence contract.
        raw=json.dumps({'scene':'court_play','phase':'set_attack',
            'summary':'A player in a red jersey prepares to shoot, while the opposing team defends.',
            'actions':['possible_shot']})
        with self.assertRaisesRegex(ValueError,'Unexpected action fields'):
            validate_response(raw,self.frames())
    def test_promotion_fields_duplicate_json_and_malformed_output_rejected(self):
        data=self.response();data['status']='reviewed'
        for raw in (json.dumps(data),'```json\n{}\n```','{"scene":"unknown","scene":"court_play"}','null','NaN'):
            with self.assertRaises(ValueError):validate_response(raw,self.frames())
    def test_missing_digest_and_timestamp_reversal_rejected(self):
        for patch in ({'image_sha256':''},{'video_ms':1000},{'frame_index':0}):
            frames=self.frames();frames[1].update(patch)
            with self.assertRaises(ValueError):validate_response(json.dumps(self.response()),frames)
    def test_duplicate_actions_and_unbounded_text_rejected(self):
        data=self.response();data['actions']*=2
        with self.assertRaises(ValueError):validate_response(json.dumps(data),self.frames())
        data=self.response();data['summary']='x'*501
        with self.assertRaises(ValueError):validate_response(json.dumps(data),self.frames())

if __name__=='__main__':unittest.main()
