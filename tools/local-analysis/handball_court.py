"""Geometric blue/orange handball-broadcast profile, not a trained keypoint model.

Outputs image-space review candidates only. No metre coordinates, formation labels,
confirmed teams or events are manufactured from colour/line evidence.
"""
import math
import cv2
import numpy as np
from PIL import Image

PROFILE = 'sesen.blue-orange-handball-court.v1'


def _polygon(contour, width, height):
    perimeter=cv2.arcLength(contour,True)
    points=cv2.approxPolyDP(cv2.convexHull(contour),max(2,perimeter*.012),True).reshape(-1,2)
    return [[round(float(x)/width,6),round(float(y)/height,6)] for x,y in points]


def detect_court(frame, person_boxes=()):
    """BGR uint8 image; boxes in image pixels. Invalid/missing evidence abstains."""
    if not isinstance(frame,np.ndarray) or frame.dtype!=np.uint8 or frame.ndim!=3 or frame.shape[2]!=3:
        raise ValueError('Expected a BGR uint8 frame')
    h,w=frame.shape[:2]
    if min(h,w)<100:raise ValueError('Frame too small')
    hsv=cv2.cvtColor(frame,cv2.COLOR_BGR2HSV)
    blue=cv2.inRange(hsv,np.array([88,55,40]),np.array([128,255,255]))
    orange=cv2.inRange(hsv,np.array([5,90,70]),np.array([30,255,255]))
    visible=np.full((h,w),255,np.uint8)
    for box in person_boxes:
        if len(box)!=4 or not all(math.isfinite(v) for v in box):raise ValueError('Invalid person box')
        x1,y1,x2,y2=box
        if x2<=x1 or y2<=y1:raise ValueError('Reversed person box')
        cv2.rectangle(visible,(max(0,int(x1)),max(0,int(y1))),
            (min(w-1,math.ceil(x2)),min(h-1,math.ceil(y2))),0,-1)
    # Restrict the profile to a substantial connected floor region, not scattered blue seats.
    floor=cv2.bitwise_or(blue,orange)
    kernel=np.ones((max(3,round(w/150))|1,)*2,np.uint8)
    floor=cv2.morphologyEx(floor,cv2.MORPH_CLOSE,kernel)
    contours,_=cv2.findContours(floor,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    unavailable={'profile':PROFILE,'state':'unavailable','court_polygon':None,'goal_area_polygon':None,
        'line_segments':[],'metric_calibration':False,'reason':'insufficient_profile_geometry'}
    if not contours:return unavailable
    contour=max(contours,key=cv2.contourArea);hull=cv2.convexHull(contour)
    area=cv2.contourArea(contour);hull_area=cv2.contourArea(hull)
    _,_,bw,bh=cv2.boundingRect(hull)
    if area/(w*h)<.22 or bw/w<.55 or bh/h<.3 or hull_area<=0 or area/hull_area<.45:
        return unavailable
    floor_mask=np.zeros((h,w),np.uint8);cv2.fillConvexPoly(floor_mask,hull,255)
    orange=cv2.bitwise_and(orange,floor_mask)
    orange=cv2.morphologyEx(orange,cv2.MORPH_CLOSE,kernel)
    zones,_=cv2.findContours(orange,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    zone=max(zones,key=cv2.contourArea) if zones else None
    zone_fraction=cv2.contourArea(zone)/(w*h) if zone is not None else 0
    white=cv2.inRange(hsv,np.array([0,0,145]),np.array([179,85,255]))
    white=cv2.bitwise_and(white,cv2.bitwise_and(floor_mask,visible))
    lines=cv2.HoughLinesP(white,1,np.pi/180,threshold=max(20,round(w*.04)),
        minLineLength=max(45,round(w*.12)),maxLineGap=max(8,round(w*.02)))
    segments=[]
    for x1,y1,x2,y2 in np.asarray(lines).reshape(-1,4) if lines is not None else []:
        segments.append([round(float(x1)/w,6),round(float(y1)/h,6),round(float(x2)/w,6),round(float(y2)/h,6)])
    # This profile needs the painted goal area and line support; a plain blue image is not a court.
    if not .015<=zone_fraction<=.5 or len(segments)<2:return unavailable
    segments=sorted(segments,key=lambda b:-(b[2]-b[0])**2-(b[3]-b[1])**2)[:40]
    return {'profile':PROFILE,'state':'image_space_candidate','court_polygon':_polygon(hull,w,h),
        'goal_area_polygon':_polygon(zone,w,h),'line_segments':segments,'metric_calibration':False,
        'reason':'unreviewed_colour_and_line_profile','evidence':{'connected_floor_fraction':round(area/(w*h),4),
            'goal_colour_fraction':round(zone_fraction,4),'line_candidates':len(segments)}}


def spatial_cues(frame, court, persons):
    """Use current observed boxes only; colour groups are not verified teams/roles."""
    if court['state']!='image_space_candidate':return {'groups':{},'near_goal_groups':[]}
    h,w=frame.shape[:2];image=Image.fromarray(cv2.cvtColor(frame,cv2.COLOR_BGR2RGB))
    from prepare_tactical_sequence import colour_observation
    polygon=np.asarray(court['court_polygon'],np.float32)*[w,h]
    goal=np.asarray(court['goal_area_polygon'],np.float32)*[w,h]
    scale=math.sqrt(cv2.contourArea(goal.astype(np.float32)))
    groups={'red':[],'white':[]}
    normalized=[{**p,'box':[p['box'][0]/w,p['box'][1]/h,p['box'][2]/w,p['box'][3]/h]} for p in persons]
    diagnostics={'low_score_or_clipped':0,'outside_candidate_region':0,'unknown_or_insufficient_colour':0}
    for person,normalized_person in zip(persons,normalized):
        b=person['box'];score=person['score']
        if len(b)!=4 or not all(math.isfinite(v) for v in [*b,score]) or not 0<=score<=1:
            raise ValueError('Invalid observed person')
        x1,y1,x2,y2=b
        # A clipped foot cannot establish contact with the visible court.
        if score<.5 or min(x1,y1)<0 or x2>w or y2>=h-2 or x2<=x1 or y2<=y1:
            diagnostics['low_score_or_clipped']+=1;continue
        foot=((x1+x2)/2,y2)
        if cv2.pointPolygonTest(polygon.astype(np.float32),foot,False)<0:
            diagnostics['outside_candidate_region']+=1;continue
        # Reuse the tested visible-patch classifier: overlapping pixels are masked,
        # never borrowed from neighbours or a remembered track identity.
        colour=colour_observation(image,normalized_person,normalized,{'red':'A','white':'B'})
        if colour['group'] not in groups or colour['support']<.5:
            diagnostics['unknown_or_insufficient_colour']+=1;continue
        distance=cv2.pointPolygonTest(goal.astype(np.float32),foot,True)
        groups[colour['group']].append({'track_id':person['track_id'],
            'foot':[round(foot[0]/w,6),round(foot[1]/h,6)],
            'near_goal_boundary':abs(distance)<=max(12,scale*.3),
            'colour_support':colour['support']})
    candidates=[]
    for colour,people in groups.items():
        near=[p for p in people if p['near_goal_boundary']]
        other=groups['white' if colour=='red' else 'red']
        if 4<=len(near)<=7 and len(other)>=3:
            xs=[p['foot'][0] for p in near];ys=[p['foot'][1] for p in near]
            if math.hypot(max(xs)-min(xs),max(ys)-min(ys))>=.12:
                candidates.append({'kind':'image_near_goal_group','colour_group':colour,
                    'track_ids':sorted(p['track_id'] for p in near),
                    'evidence_quality':'unreviewed_image_geometry_and_colours',
                    'not_inferred':['defending_team','formation','possession','outcome']})
    return {'groups':groups,'near_goal_groups':candidates,'diagnostics':diagnostics}


def temporal_cues(frames,minimum_ms=2000,sample_interval_ms=100):
    """Require contiguous observations; gaps, cuts and unsupported frames break cues."""
    if minimum_ms<2000:raise ValueError('Minimum evidence duration is two seconds')
    if not math.isfinite(sample_interval_ms) or sample_interval_ms<=0:
        raise ValueError('Positive sample interval required')
    output=[];runs={}
    def flush(key):
        run=runs.pop(key,None)
        if run and run['end_ms']-run['start_ms']>=minimum_ms:
            output.append({**run,'track_ids':sorted(run['track_ids']),'status':'unreviewed',
                'kind':'image_near_goal_group','not_a_formation':True})
    previous=None
    for frame in frames:
        if not math.isfinite(frame['video_ms']) or frame['video_ms']<0:
            raise ValueError('Invalid source timestamp')
        if previous is not None and (frame['scene']!=previous['scene'] or frame['frame_index']!=previous['frame_index']+1
                or abs(frame['video_ms']-previous['video_ms']-sample_interval_ms)>1):
            for key in list(runs):flush(key)
        keys=set()
        for cue in frame['spatial']['near_goal_groups']:
            key=cue['colour_group'];keys.add(key)
            ids=set(cue['track_ids'])
            if key in runs and len(runs[key]['track_ids']|ids)>10:flush(key)
            if key not in runs:runs[key]={'colour_group':key,'scene':frame['scene'],'start_ms':frame['video_ms'],
                'end_ms':frame['video_ms'],'frame_indices':[],'track_ids':set()}
            run=runs[key];run['end_ms']=frame['video_ms'];run['frame_indices'].append(frame['frame_index']);run['track_ids'].update(ids)
        for key in list(runs):
            if key not in keys:flush(key)
        previous=frame
    for key in list(runs):flush(key)
    return output
