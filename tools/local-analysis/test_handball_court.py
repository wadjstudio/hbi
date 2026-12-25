import unittest
import cv2
import numpy as np
from handball_court import detect_court,temporal_cues

class CourtTests(unittest.TestCase):
    def test_plain_blue_and_crowd_colours_are_not_metric_court(self):
        for colour in ((150,100,40),(90,90,90),(0,0,0)):
            frame=np.full((540,960,3),colour,np.uint8)
            result=detect_court(frame)
            self.assertEqual(result['state'],'unavailable')
            self.assertFalse(result['metric_calibration'])

    def test_visible_profile_returns_bounded_image_candidates_only(self):
        frame=np.full((540,960,3),(150,100,40),np.uint8)
        cv2.ellipse(frame,(900,270),(220,200),0,90,270,(40,140,220),-1)
        cv2.line(frame,(20,500),(940,500),(240,240,240),4)
        cv2.line(frame,(100,20),(100,500),(240,240,240),4)
        result=detect_court(frame)
        self.assertEqual(result['state'],'image_space_candidate')
        self.assertFalse(result['metric_calibration'])
        self.assertTrue(all(0<=v<=1 for p in result['court_polygon'] for v in p))
        self.assertNotIn('homography',result)

    def test_wrong_image_and_nonfinite_box_rejected(self):
        with self.assertRaises(ValueError):detect_court(np.zeros((100,100),np.uint8))
        with self.assertRaises(ValueError):detect_court(np.zeros((540,960,3),np.uint8),[[0,0,float('nan'),20]])

    def test_scene_changes_and_missing_evidence_do_not_make_long_tactics(self):
        def row(i,scene=0,candidate=True):
            return {'frame_index':i,'video_ms':i*100,'scene':scene,
                'spatial':{'near_goal_groups':[{'colour_group':'red','track_ids':[1,2,3,4]}] if candidate else []}}
        self.assertEqual(temporal_cues([row(i,0 if i<12 else 1) for i in range(25)]),[])
        self.assertEqual(temporal_cues([row(i,candidate=i!=12) for i in range(25)]),[])
        cues=temporal_cues([row(i) for i in range(25)])
        self.assertEqual(len(cues),1)
        self.assertTrue(cues[0]['not_a_formation'])
        self.assertEqual(cues[0]['status'],'unreviewed')

    def test_timestamp_jumps_and_reversal_break_continuity(self):
        def rows(times):
            return [{'frame_index':i,'video_ms':t,'scene':0,'spatial':{'near_goal_groups':[
                {'colour_group':'red','track_ids':[1,2,3,4]}]}} for i,t in enumerate(times)]
        self.assertEqual(temporal_cues(rows([i*100 for i in range(12)]+[5000+i*100 for i in range(12)])),[])
        self.assertEqual(temporal_cues(rows([i*100 for i in range(12)]+[i*100 for i in range(12)])),[])
        self.assertEqual(temporal_cues(rows([0,100,20000])),[])
        with self.assertRaises(ValueError):temporal_cues(rows([float('nan')]))
        with self.assertRaises(ValueError):temporal_cues([],sample_interval_ms=0)

if __name__=='__main__':unittest.main()
