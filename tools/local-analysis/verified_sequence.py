"""Local source-PTS extraction: selected decoded frames, never FPS-resynthesized."""
import argparse
from fractions import Fraction
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess

from PIL import Image

TIME_BASE = re.compile(r'config in time_base:\s*(\d+/\d+)')
FRAME = re.compile(r'\bn:\s*(\d+)\s+pts:\s*(-?\d+)\s+pts_time:')


def parse_timestamps(log, origin):
    """Pair each encoded image with showinfo from the SAME decoder invocation."""
    bases=TIME_BASE.findall(log)
    if len(bases)!=1:
        raise ValueError('Expected exactly one decoded-frame timestamp stream')
    time_base=Fraction(bases[0])
    frames=[]
    previous=None
    for index,pts in FRAME.findall(log):
        index,pts=int(index),int(pts)
        at=(pts*time_base-origin)*1000
        if index!=len(frames) or previous is not None and at<=previous:
            raise ValueError('Missing, repeated or reversed decoded PTS')
        frames.append({'frame_index':index,'source_pts':pts,'video_ms':float(at)})
        previous=at
    if not frames:
        raise ValueError('Decoder supplied no timestamped frames')
    return str(time_base),frames


def extract(video,output,start_ms,end_ms,sample_hz=10,expected_sha256=None,image_width=640):
    if (type(start_ms) is not int or type(end_ms) is not int or
        not 0<=start_ms<end_ms or end_ms-start_ms>15000 or
        type(sample_hz) is not int or not 5<=sample_hz<=25):
        raise ValueError('Choose a 0–15 second interval and integer5–25Hz sampling ceiling')
    if image_width is not None and (type(image_width) is not int or not 16<=image_width<=4096):
        raise ValueError('Image width must be an integer16–4096, or None for native resolution')
    video=Path(video).resolve(strict=True)
    output=Path(output).resolve()
    if output.exists():raise ValueError('A new output directory is required')
    ffmpeg,ffprobe=shutil.which('ffmpeg'),shutil.which('ffprobe')
    if not ffmpeg or not ffprobe:raise RuntimeError('FFmpeg and FFprobe are required')
    before=video.stat()
    with video.open('rb') as stream:
        digest=hashlib.file_digest(stream,'sha256').hexdigest()
    if expected_sha256 is not None and digest!=expected_sha256:
        raise ValueError('Original source SHA256 mismatch')
    probe=json.loads(subprocess.run([ffprobe,'-v','error','-show_streams','-show_format','-of','json',str(video)],
        capture_output=True,encoding='utf8',check=True,timeout=45).stdout)
    source=next(s for s in probe['streams'] if s['codec_type']=='video')
    duration=(float(source['duration']) if 'duration' in source else
              float(probe['format']['duration'])-float(Fraction(source.get('start_time','0'))))*1000
    if end_ms>duration:raise ValueError('Interval exceeds video duration')
    origin=Fraction(source.get('start_time','0'))
    # Reject transforms we do not explicitly account for in the box coordinate system.
    if any(int(d.get('rotation',0))%360 for d in source.get('side_data_list',[])):
        raise ValueError('Rotated media needs an explicit coordinate transform')
    output.mkdir(parents=True,exist_ok=False)
    images=output/'frames';images.mkdir()
    # Input-bounded seek plus copyts keeps original presentation timestamps.
    # select drops frames only; unlike fps it cannot duplicate/interpolate a frame.
    gap=1/sample_hz-0.00001
    # Demuxer -t can deliver a boundary frame; trim enforces the half-open interval.
    filters=(f"trim=start={float(origin)+start_ms/1000}:end={float(origin)+end_ms/1000},"
             f"select=isnan(prev_selected_t)+gte(t-prev_selected_t\\,{gap:.8f}),showinfo")
    if image_width is not None:
        filters+=f',scale={image_width}:-2'
    command=[ffmpeg,'-hide_banner','-nostdin','-threads','1','-copyts',
        '-ss',str(start_ms/1000),'-t',str((end_ms-start_ms)/1000),'-i',str(video),
        '-map',f"0:{source['index']}",'-an','-vf',filters,'-fps_mode','passthrough',
        '-q:v','2','-start_number','0',str(images/'frame-%04d.jpg')]
    decoded=subprocess.run(command,capture_output=True,encoding='utf8',errors='replace',timeout=180)
    (output/'decode.log').write_text(decoded.stderr,encoding='utf8')
    decoded.check_returncode()
    time_base,frames=parse_timestamps(decoded.stderr,origin)
    files=sorted(images.glob('frame-*.jpg'))
    if len(files)!=len(frames) or len(files)>375:
        raise ValueError('Image count differs from timestamp records or exceeds limit')
    for frame,path in zip(frames,files,strict=True):
        if not start_ms<=frame['video_ms']<end_ms:
            raise ValueError('Decoded PTS outside requested source interval')
        with Image.open(path) as image:
            width,height=image.size
        frame.update(image=f'frames/{path.name}',image_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                     width=width,height=height)
    after=video.stat()
    if (before.st_size,before.st_mtime_ns)!=(after.st_size,after.st_mtime_ns):
        raise ValueError('Original source changed during extraction')
    result={'schema':'sesen.verified-sequence.v1','status':'unreviewed',
        'source':{'name':video.name,'sha256':digest,'size_bytes':before.st_size,
            'width':source['width'],'height':source['height'],'duration_ms':duration,
            'stream_index':source['index'],'stream_start_time':str(origin)},
        'time_basis':'decoded-source-pts','time_base':time_base,'decoded_pts_verified':True,
        'start_ms':start_ms,'end_ms':end_ms,'sample_hz_ceiling':sample_hz,
        'frame_extraction':{'resolution':'native' if image_width is None else 'scaled',
            'requested_width':image_width,'encoding':'jpeg','ffmpeg_quality':2},
        'frames':frames,'confirmed_events':[],
        'limitations':['Video PTS are not game-clock timestamps',
            'Images are JPEG re-encodings; native resolution preserves dimensions, not lossless pixels',
            'Selected decoded frames are temporally ordered; intervening native frames are omitted',
            'No tracking identities, ball trajectory, court metres or tactical events inferred']}
    (output/'sequence.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    return result


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--video',required=True,type=Path)
    parser.add_argument('--out',required=True,type=Path)
    parser.add_argument('--start-ms',required=True,type=int)
    parser.add_argument('--end-ms',required=True,type=int)
    parser.add_argument('--sample-hz',type=int,default=10)
    parser.add_argument('--sha256')
    resolution=parser.add_mutually_exclusive_group()
    resolution.add_argument('--image-width',type=int,default=640)
    resolution.add_argument('--native-resolution',action='store_true')
    args=parser.parse_args()
    width=None if args.native_resolution else args.image_width
    data=extract(args.video,args.out,args.start_ms,args.end_ms,args.sample_hz,args.sha256,image_width=width)
    print(json.dumps({'complete':True,'frames':len(data['frames']),
        'first_video_ms':data['frames'][0]['video_ms'],'last_video_ms':data['frames'][-1]['video_ms'],
        'time_base':data['time_base'],'decoded_pts_verified':True}))
