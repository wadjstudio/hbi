"""Reuse local detectors/tracker on exact source-PTS images; no tactical promotion."""
import argparse
import json
from pathlib import Path
import time

import numpy as np
from PIL import Image
from byte_tracker import ByteTrackMatcher
from compare_tracking import cut_score
from detector import PersonDetector
from handball_court import detect_court
from prepare_tactical_sequence import colour_observation
from verified_evidence import verify_sequence


def analyze(sequence,model,output):
    sequence=Path(sequence).resolve(strict=True);output=Path(output).resolve()
    if output.exists():raise ValueError('Use a new output file')
    data,sequence_hash=verify_sequence(sequence)
    detector=PersonDetector(model,threshold=.1,nms_threshold=.65)
    tracker=ByteTrackMatcher(fps=data['sample_hz_ceiling'])
    rows=[];previous=None;scene=0;last=None;started=time.monotonic()
    for frame in data['frames']:
        image=Image.open(sequence.parent/frame['image']).convert('RGB')
        previous,change=cut_score(image,previous)
        reset=change>35 or last is not None and frame['video_ms']-last>300
        if reset:scene+=1;tracker.reset()
        groups,timing=detector.detect_classes(image,{0:.1,32:.1})
        tracks=tracker.update(groups['person'])
        normalized=[{**p,'box':[p['box'][0]/image.width,p['box'][1]/image.height,
            p['box'][2]/image.width,p['box'][3]/image.height]} for p in tracks]
        people=[{**p,'colour':colour_observation(image,p,normalized,{}),'court_point':None}
                for p in normalized]
        court=detect_court(np.asarray(image)[:,:,::-1].copy(),[p['box'] for p in groups['person']])
        balls=[{**p,'box':[p['box'][0]/image.width,p['box'][1]/image.height,
            p['box'][2]/image.width,p['box'][3]/image.height],'status':'unreviewed'} for p in groups['sports_ball']]
        rows.append({**frame,'scene':scene,'cut_heuristic':bool(reset),'cut_score':round(change,3),
            'persons':people,'ball_proposals':balls,'court_candidate':court,'timings':timing})
        last=frame['video_ms']
        if len(rows)%10==0:print(json.dumps({'analyzed':len(rows),'target':len(data['frames']),
            'elapsed_seconds':round(time.monotonic()-started,2)}),flush=True)
    # Revalidate original evidence after the long inference pass too.
    _,after_hash=verify_sequence(sequence)
    if after_hash!=sequence_hash:raise ValueError('Source manifest changed during analysis')
    result={**data,'schema':'sesen.verified-analysis.v1','sequence_sha256':sequence_hash,
        'engine':{'detector':detector.model_name,'model_sha256':detector.model_sha256,
            'tracker':'supervision0.27.0 ByteTrack','tracker_fps_assumption':data['sample_hz_ceiling'],
            'time_handling':'Decoded PTS retained; tracker internal step uses sampling ceiling; gaps>300ms reset'},
        'frames':rows,'elapsed_seconds':round(time.monotonic()-started,3),'accuracy_measured':False,
        'tactical_proposals':[],'confirmed_events':[],
        'tactical_gates':{'ready':False,'reasons':['No reviewed team mapping or player identities',
            'Court candidates are image-space geometry, not metric calibration',
            'Generic sports-ball proposals are not a validated ball trajectory']},
        'limitations':data['limitations']+['Track IDs are scene-local and can switch under occlusion',
            'Colour is an observation, not a verified team; no remembered colour through occlusion',
            'No player speed, possession, shot or pivot cooperation inferred from these cues']}
    output.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    print(json.dumps({'complete':True,'frames':len(rows),'elapsed_seconds':result['elapsed_seconds'],
        'tracked_observations':sum(len(f['persons']) for f in rows),
        'ball_proposals':sum(len(f['ball_proposals']) for f in rows),
        'court_candidate_frames':sum(f['court_candidate']['state']=='image_space_candidate' for f in rows),
        'confirmed_events':0}),flush=True)
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sequence',required=True,type=Path)
    parser.add_argument('--model',required=True,type=Path)
    parser.add_argument('--out',required=True,type=Path)
    args=parser.parse_args();analyze(args.sequence,args.model,args.out)
