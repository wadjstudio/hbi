"""Strict boundary for sampled-video model hypotheses; never confirmed events."""
import hashlib
import copy
import json
import math
import re

SCENES=('court_play','close_up','audience','unknown')
PHASES=('set_attack','transition','restart_setup','unknown')
ACTIONS=('possible_shot','possible_cross','possible_screen','possible_wing_entry','possible_pivot_cooperation')
RESPONSE_SCHEMA={
    'type':'object','additionalProperties':False,'required':['scene','phase','summary','actions'],
    'properties':{
        'scene':{'type':'string','enum':list(SCENES)},
        'phase':{'type':'string','enum':list(PHASES)},
        'summary':{'type':'string','minLength':1,'maxLength':500},
        'actions':{'type':'array','maxItems':2,'items':{
            'type':'object','additionalProperties':False,'required':['kind','evidence_frames','reason'],
            'properties':{'kind':{'type':'string','enum':list(ACTIONS)},
                'evidence_frames':{'type':'array','minItems':2,'maxItems':8,'uniqueItems':True,'items':{'type':'integer'}},
                'reason':{'type':'string','minLength':1,'maxLength':300}}}},
    },
}


def response_schema(frame_indices):
    """Constrain generation too; output validation remains independently required."""
    if not 1<=len(frame_indices)<=8 or any(type(i) is not int or i<0 for i in frame_indices) or frame_indices!=sorted(set(frame_indices)):
        raise ValueError('Unique ordered frame indices required')
    schema=copy.deepcopy(RESPONSE_SCHEMA)
    if len(frame_indices)==1:
        schema['properties']['actions']={'type':'array','items':{},'maxItems':0}
    else:
        schema['properties']['actions']['items']['properties']['evidence_frames']['items']['enum']=frame_indices
    return schema


def _object(pairs):
    result={}
    for key,value in pairs:
        if key in result:raise ValueError('Duplicate JSON field')
        result[key]=value
    return result


def validate_response(text,frames):
    """Frames are supplied by the trusted source-bound caller, not the model."""
    if not isinstance(text,str) or len(text)>16000:raise ValueError('Unbounded model response')
    if not 1<=len(frames)<=8:raise ValueError('One to eight sampled frames required')
    known=set();previous=-1;previous_index=-1
    for frame in frames:
        index,at=frame['frame_index'],frame['video_ms']
        if type(index) is not int or index<=previous_index or index in known or type(at) not in (int,float) or not math.isfinite(at) or at<0 or at<=previous:
            raise ValueError('Invalid source frame grid')
        if not re.fullmatch('[a-f0-9]{64}',str(frame['image_sha256'])):raise ValueError('Frame digest required')
        known.add(index);previous=at;previous_index=index
    try:data=json.loads(text,object_pairs_hook=_object,parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite JSON')))
    except (json.JSONDecodeError,TypeError) as error:raise ValueError('Expected a single JSON object') from error
    if not isinstance(data,dict) or set(data)!={'scene','phase','summary','actions'}:raise ValueError('Unexpected response fields')
    if data['scene'] not in SCENES or data['phase'] not in PHASES:raise ValueError('Unsupported scene/phase')
    if not isinstance(data['summary'],str) or not 1<=len(data['summary'].strip())<=500:raise ValueError('Invalid summary')
    if not isinstance(data['actions'],list) or len(data['actions'])>2:raise ValueError('Too many action hypotheses')
    if data['scene']!='court_play' and (data['phase']!='unknown' or data['actions']):
        raise ValueError('Non-play scene cannot supply tactical actions')
    seen=set()
    for action in data['actions']:
        if not isinstance(action,dict) or set(action)!={'kind','evidence_frames','reason'}:raise ValueError('Unexpected action fields')
        if action['kind'] not in ACTIONS:raise ValueError('Unsupported action kind')
        evidence=action['evidence_frames']
        if not isinstance(evidence,list) or not 2<=len(evidence)<=8 or any(type(i) is not int or i not in known for i in evidence):
            raise ValueError('Evidence must reference supplied frames')
        if evidence!=sorted(set(evidence)):raise ValueError('Evidence must be unique and ordered')
        if not isinstance(action['reason'],str) or not 1<=len(action['reason'].strip())<=300:raise ValueError('Invalid action reason')
        signature=(action['kind'],tuple(evidence))
        if signature in seen:raise ValueError('Duplicate action hypothesis')
        seen.add(signature)
    return data


def bind_response(text,frames,source_sha256,model_sha256,prompt):
    for value in (source_sha256,model_sha256):
        if not re.fullmatch('[a-f0-9]{64}',str(value)):raise ValueError('Source/model digest required')
    data=validate_response(text,frames)
    return {'schema':'sesen.video-reasoning.v1','status':'unreviewed',
        'source_sha256':source_sha256,'model_sha256':model_sha256,
        'prompt_sha256':hashlib.sha256(prompt.encode('utf8')).hexdigest(),
        'time_basis':'sampled_source_video','frames':copy.deepcopy(frames),'interpretation':data,
        'confirmed_events':[],'accuracy_measured':False,
        'limitations':['Sampled-image model hypotheses are not measured tactics or ball trajectories',
            'Image hashes and valid JSON verify provenance and format, not visual truth',
            'No calibrated confidence, player identity, metric positions or outcomes are supplied']}
