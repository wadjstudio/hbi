"""Package exact local evidence and overlays into a standalone offline review."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
from analyze_verified_sequence import verify_sequence


def build(sequence_path,analysis_path,output,vlm_path=None):
    sequence_path=Path(sequence_path).resolve(strict=True)
    analysis_path=Path(analysis_path).resolve(strict=True);output=Path(output).resolve()
    if output.exists():raise ValueError('Choose a new review file')
    sequence,sequence_hash=verify_sequence(sequence_path)
    raw=analysis_path.read_bytes();analysis=json.loads(raw)
    if (analysis.get('schema')!='sesen.verified-analysis.v1' or analysis['sequence_sha256']!=sequence_hash or
        analysis['source']['sha256']!=sequence['source']['sha256'] or
        len(analysis['frames'])!=len(sequence['frames'])):
        raise ValueError('Analysis is not bound to this exact decoded sequence')
    images=[]
    for evidence,observed in zip(sequence['frames'],analysis['frames'],strict=True):
        if any(observed[k]!=evidence[k] for k in ['frame_index','source_pts','video_ms','image','image_sha256','width','height']):
            raise ValueError('Analysis/image timestamps or geometry do not match')
        images.append('data:image/jpeg;base64,'+base64.b64encode((sequence_path.parent/evidence['image']).read_bytes()).decode('ascii'))
    payload={'analysis':analysis,'analysis_sha256':hashlib.sha256(raw).hexdigest(),'images':images}
    if vlm_path is not None:
        vlm_path=Path(vlm_path)
        if vlm_path.stat().st_size>5_000_000:raise ValueError('Unbounded model hypothesis file')
        proposals=json.loads(vlm_path.read_text(encoding='utf8'))
        if (proposals.get('schema')!='sesen.temporal-vlm-evaluation.v1' or
            proposals['sequence_sha256']!=sequence_hash or proposals['analysis_sha256']!=payload['analysis_sha256'] or
            proposals['source_sha256']!=sequence['source']['sha256'] or proposals['confirmed_events']):
            raise ValueError('Model hypotheses belong to a different sequence or were promoted')
        if not isinstance(proposals['windows'],list) or not 1<=len(proposals['windows'])<=12:
            raise ValueError('Expected a bounded model window list')
        for window in proposals['windows']:
            if (window.get('status')!='unreviewed' or window.get('confirmed_events')!=[] or
                window.get('accuracy_measured') is not False or
                any(window[k]!=proposals[k] for k in ['source_sha256','sequence_sha256','analysis_sha256'])):
                raise ValueError('Window provenance/status mismatch')
            ids=[]
            for frame in window['frames']:
                index=frame['frame_index']
                if type(index) is not int or not 0<=index<len(sequence['frames']) or frame!=sequence['frames'][index]:
                    raise ValueError('Window evidence differs from the exact decoded frame')
                ids.append(index)
            if not 1<=len(ids)<=8 or ids!=sorted(set(ids)):
                raise ValueError('Invalid window evidence order or count')
        payload['model_outputs']=proposals['windows']
    encoded=json.dumps(payload,ensure_ascii=True).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
    page=Path(__file__).with_name('verified_review.html').read_text(encoding='utf8').replace('__SESEN_DATA__',encoded)
    output.write_text(page,encoding='utf8')
    print(json.dumps({'review':str(output),'frames':len(images),'bytes':output.stat().st_size,'network_required':False}))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sequence',type=Path,required=True);parser.add_argument('--analysis',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--vlm-results',type=Path)
    args=parser.parse_args();build(args.sequence,args.analysis,args.out,args.vlm_results)
